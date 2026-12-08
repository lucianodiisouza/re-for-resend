import { Hono } from 'hono';

import { sql } from '../db.ts';
import { env } from '../env.ts';
import { OverflowTally, RateLimiter } from '../limits.ts';
import { slimPayload } from '../payload.ts';
import { verify } from '../svix.ts';
import { enqueueEvent } from '../worker.ts';

export const hook = new Hono();

// Only signed events count, so someone without the signing secret cannot use up a hook's budget.
const perHook = new RateLimiter(env.LIMIT_HOOK_EVENTS_PER_MIN, 60_000);
const overflow = new OverflowTally();

// Verify, store, enqueue, answer 200. Nothing slow happens here: Resend retries on timeouts, and a
// stored event survives a broken worker until it is fixed.
hook.post('/:hookId', async (c) => {
  const [sub] = await sql<{ id: string; signing_secret: string | null }[]>`
    select id, signing_secret from subscriptions where hook_id = ${c.req.param('hookId')}`;
  // Unknown or not yet connected: 404 so Resend eventually disables a webhook nobody owns.
  if (!sub?.signing_secret) return c.json({ error: 'not_found' }, 404);
  const body = await c.req.text();
  const h = { id: c.req.header('svix-id'), timestamp: c.req.header('svix-timestamp'), signature: c.req.header('svix-signature') };
  if (!verify(sub.signing_secret, h, body)) return c.json({ error: 'bad_signature' }, 401);

  let payload: { type?: unknown };
  try {
    payload = JSON.parse(body);
  } catch {
    return c.json({ error: 'bad_json' }, 400);
  }
  const type = typeof payload.type === 'string' ? payload.type : 'unknown';

  // Over the limit: acknowledge (an error would only make Resend retry the same flood later), but store
  // and queue nothing. The event is tallied in memory and written out in bulk (see flushOverflow).
  if (!perHook.take(sub.id).ok) {
    overflow.add(sub.id, type);
    return c.json({ ok: true, dropped: true }, 202);
  }

  // Only the fields a push needs are stored, and only until the event is handled.
  const [row] = await sql<{ id: string }[]>`
    insert into events (subscription_id, svix_id, type, payload)
    values (${sub.id}, ${h.id!}, ${type}, ${sql.json(slimPayload(type, payload as { data?: unknown }) as never)})
    on conflict (subscription_id, svix_id) do nothing returning id`;
  await sql`update subscriptions set last_event_at = now() where id = ${sub.id}`;
  // A retried delivery is acknowledged without being processed twice.
  if (row) await enqueueEvent(row.id);
  return c.json({ ok: true });
});

// One statement per subscription that overflowed: sent/bounced still feed the bounce rate counters, and
// the dropped count shows up in the day's numbers.
export async function flushOverflow() {
  const minute = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  for (const [id, t] of overflow.drain()) {
    try {
      if (t.sent || t.bounced) {
        await sql`
          insert into counters (subscription_id, minute, sent, bounced) values (${id}, ${minute}, ${t.sent}, ${t.bounced})
          on conflict (subscription_id, minute)
          do update set sent = counters.sent + ${t.sent}, bounced = counters.bounced + ${t.bounced}`;
      }
      await sql`
        insert into daily (subscription_id, day, dropped) values (${id}, current_date, ${t.dropped})
        on conflict (subscription_id, day) do update set dropped = daily.dropped + ${t.dropped}`;
      await sql`update subscriptions set last_event_at = now() where id = ${id}`;
    } catch (e) {
      // The subscription may have been deleted meanwhile (foreign key); the tally is only a count.
      console.error('overflow flush', id, e);
    }
  }
}

export function startOverflowFlush(everyMs = 5_000) {
  setInterval(() => void flushOverflow(), everyMs).unref();
}
