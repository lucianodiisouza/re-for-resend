import { Hono } from 'hono';

import { sql } from '../db.ts';
import { verify } from '../svix.ts';
import { enqueueEvent } from '../worker.ts';

export const hook = new Hono();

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
  const [row] = await sql<{ id: string }[]>`
    insert into events (subscription_id, svix_id, type, payload)
    values (${sub.id}, ${h.id!}, ${type}, ${sql.json(payload as never)})
    on conflict (subscription_id, svix_id) do nothing returning id`;
  await sql`update subscriptions set last_event_at = now() where id = ${sub.id}`;
  // A retried delivery is acknowledged without being processed twice.
  if (row) await enqueueEvent(row.id);
  return c.json({ ok: true });
});
