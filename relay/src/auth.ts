import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Context, Next } from 'hono';

import { sql } from './db.ts';
import { env } from './env.ts';
import { RateLimiter } from './limits.ts';

// Devices authenticate with "Authorization: Bearer <deviceId>.<key>". The key is random, shown once
// at registration, and stored only as a SHA-256 hash.

export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');
export const newKey = () => randomBytes(32).toString('base64url');
export const newHookId = () => randomBytes(18).toString('base64url');

export type Device = { id: string; locale: string; push_token: string | null };
export type Env = { Variables: { device: Device } };

const UUID = /^[0-9a-f-]{36}$/i;

export const tooMany = (c: Context, retryAfter: number) => {
  c.header('Retry-After', String(retryAfter));
  return c.json({ error: 'rate_limited', retryAfter }, 429);
};

// Per device, after the key checks out: a stranger cannot spend someone else's budget.
const perDevice = new RateLimiter(env.LIMIT_DEVICE_PER_MIN, 60_000);

export async function requireDevice(c: Context<Env>, next: Next) {
  const raw = c.req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const [id, key] = raw.split('.');
  if (!id || !key || !UUID.test(id)) return c.json({ error: 'unauthorized' }, 401);
  const [row] = await sql<(Device & { key_hash: string })[]>`
    select id, locale, push_token, key_hash from devices where id = ${id}`;
  const given = Buffer.from(hashKey(key));
  if (!row || given.length !== row.key_hash.length || !timingSafeEqual(given, Buffer.from(row.key_hash))) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  const t = perDevice.take(row.id);
  if (!t.ok) return tooMany(c, t.retryAfter);
  await sql`update devices set last_seen = now() where id = ${id} and last_seen < now() - interval '1 hour'`;
  c.set('device', { id: row.id, locale: row.locale, push_token: row.push_token });
  await next();
}
