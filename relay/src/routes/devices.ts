import { Hono } from 'hono';
import { z } from 'zod';

import { hashKey, newKey, requireDevice, type Env } from '../auth.ts';
import { sql } from '../db.ts';
import { push } from '../expo.ts';
import { hookCache } from '../hook-cache.ts';
import { testMessage } from '../messages.ts';

const token = z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[\w-]+\]$/);

export const devices = new Hono<Env>();

// Registration is open (the app has no account), so it is rate limited by IP in index.ts.
devices.post('/', async (c) => {
  const body = z
    .object({ platform: z.enum(['ios', 'android']), locale: z.string().max(20), pushToken: token.nullable().optional() })
    .parse(await c.req.json());
  const key = newKey();
  const [row] = await sql<{ id: string }[]>`
    insert into devices (key_hash, platform, locale, push_token)
    values (${hashKey(key)}, ${body.platform}, ${body.locale}, null) returning id`;
  if (body.pushToken) await setToken(row!.id, body.pushToken);
  return c.json({ deviceId: row!.id, deviceKey: key }, 201);
});

devices.use('/me', requireDevice);
devices.use('/me/*', requireDevice);

devices.patch('/me', async (c) => {
  const body = z
    .object({ locale: z.string().max(20).optional(), pushToken: token.nullable().optional(), pushDenied: z.boolean().optional() })
    .parse(await c.req.json());
  const id = c.get('device').id;
  if (body.locale) await sql`update devices set locale = ${body.locale} where id = ${id}`;
  if (body.pushDenied !== undefined) await sql`update devices set push_denied = ${body.pushDenied} where id = ${id}`;
  if (body.pushToken !== undefined) await setToken(id, body.pushToken);
  return c.json({ ok: true });
});

// "Apagar meus dados do relay": everything for this device goes, subscriptions and events included.
devices.delete('/me', async (c) => {
  const id = c.get('device').id;
  const hooks = await sql<{ hook_id: string }[]>`select hook_id from subscriptions where device_id = ${id}`;
  await sql`delete from devices where id = ${id}`;
  for (const h of hooks) hookCache.delete(h.hook_id);
  return c.body(null, 204);
});

devices.post('/me/test', async (c) => {
  const d = c.get('device');
  if (!d.push_token) return c.json({ error: 'no_push_token' }, 409);
  const ok = await push(d.id, d.push_token, { ...testMessage(d.locale), data: { kind: 'test' } });
  return ok ? c.json({ ok: true }) : c.json({ error: 'device_not_registered' }, 410);
});

// A token belongs to one install: a reinstall registers anew, so the old row lets go of it.
async function setToken(id: string, t: string | null) {
  await sql.begin(async (tx) => {
    if (t) await tx`update devices set push_token = null where push_token = ${t} and id <> ${id}`;
    await tx`update devices set push_token = ${t}, push_denied = false where id = ${id}`;
  });
}
