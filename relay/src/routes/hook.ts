import { Hono } from 'hono';

import { sql } from '../db.ts';
import { env } from '../env.ts';
import { hookCache } from '../hook-cache.ts';
import { EventTally, RateLimiter } from '../limits.ts';
import { slimPayload } from '../payload.ts';
import { verify } from '../svix.ts';
import { enqueueEvent } from '../worker.ts';

export const hook = new Hono();

// Only signed events count, so someone without the signing secret cannot use up a hook's budget.
const perHook = new RateLimiter(env.LIMIT_HOOK_EVENTS_PER_MIN, 60_000);
const tally = new EventTally();

async function lookup(hookId: string) {
  const cached = hookCache.get(hookId);
  if (cached) return cached;
  const [sub] = await sql<{ id: string; signing_secret: string | null }[]>`
    select id, signing_secret from subscriptions where hook_id = ${hookId}`;
  if (!sub?.signing_secret) return null;
  const found = { id: sub.id, secret: sub.signing_secret };
  hookCache.set(hookId, found);
  return found;
}

// Verify, store, enqueue, answer 200. Nothing slow happens here: Resend retries on timeouts, and a
// stored event survives a broken worker until it is fixed.
hook.post('/:hookId', async (c) => {
  const sub = await lookup(c.req.param('hookId'));
  // Unknown or not yet connected: 404 so Resend eventually disables a webhook nobody owns.
  if (!sub) return c.json({ error: 'not_found' }, 404);
  const body = await c.req.text();
  const h = { id: c.req.header('svix-id'), timestamp: c.req.header('svix-timestamp'), signature: c.req.header('svix-signature') };
  if (!verify(sub.secret, h, body)) return c.json({ error: 'bad_signature' }, 401);

  let payload: { type?: unknown };
  try {
    payload = JSON.parse(body);
  } catch {
    return c.json({ error: 'bad_json' }, 400);
  }
  const type = typeof payload.type === 'string' ? payload.type : 'unknown';

  // email.sent is most of the traffic and never makes a push: it only feeds the bounce rate. It is
  // counted in memory and written in bulk (flushTally), with no row and no job, and it does not use up
  // the hook's budget, so a big broadcast cannot crowd out the bounces that follow it. A delivery Resend
  // retries would count twice, but Resend only retries what was not answered 2xx.
  if (type === 'email.sent') {
    tally.accept(sub.id, type);
    return c.json({ ok: true });
  }

  // Over the limit: acknowledge (an error would only make Resend retry the same flood later), but store
  // and queue nothing. The event is tallied and written out in bulk.
  if (!perHook.take(sub.id).ok) {
    tally.drop(sub.id, type);
    return c.json({ ok: true, dropped: true }, 202);
  }

  // Only the fields a push needs are stored, and only until the event is handled.
  const [row] = await sql<{ id: string }[]>`
    insert into events (subscription_id, svix_id, type, payload)
    values (${sub.id}, ${h.id!}, ${type}, ${sql.json(slimPayload(type, payload as { data?: unknown }) as never)})
    on conflict (subscription_id, svix_id) do nothing returning id`;
  tally.accept(sub.id, type); // marks the subscription seen
  // A retried delivery is acknowledged without being processed twice.
  if (row) await enqueueEvent(row.id);
  return c.json({ ok: true });
});

// Everything tallied since the last flush, in one transaction of three statements however many
// subscriptions it covers: sent/bounced feed the bounce rate counters, dropped goes into the day's
// numbers, and every subscription that got an event is marked seen. Subscriptions deleted meanwhile are
// left out by the joins.
export async function flushTally() {
  const rows = tally.drain();
  if (!rows.length) return;
  const minute = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const ids = rows.map(([id]) => id);
  const sent = rows.map(([, t]) => t.sent);
  const bounced = rows.map(([, t]) => t.bounced);
  const dropped = rows.map(([, t]) => t.dropped);
  try {
    await sql.begin(async (tx) => {
      await tx`
        insert into counters (subscription_id, minute, sent, bounced)
        select t.id, ${minute}, t.sent, t.bounced
        from unnest(${ids}::uuid[], ${sent}::int[], ${bounced}::int[]) as t(id, sent, bounced)
        join subscriptions s on s.id = t.id
        where t.sent > 0 or t.bounced > 0
        on conflict (subscription_id, minute)
        do update set sent = counters.sent + excluded.sent, bounced = counters.bounced + excluded.bounced`;
      await tx`
        insert into daily (subscription_id, day, dropped)
        select t.id, current_date, t.dropped
        from unnest(${ids}::uuid[], ${dropped}::int[]) as t(id, dropped)
        join subscriptions s on s.id = t.id
        where t.dropped > 0
        on conflict (subscription_id, day) do update set dropped = daily.dropped + excluded.dropped`;
      await tx`update subscriptions set last_event_at = now() where id = any(${ids}::uuid[])`;
    });
  } catch (e) {
    // Only counts are lost this way, never an event that makes a push.
    console.error('tally flush', e);
  }
}

export function startTallyFlush(everyMs = 5_000) {
  setInterval(() => void flushTally(), everyMs).unref();
}
