import { serve } from '@hono/node-server';
import { X509Certificate } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { ZodError } from 'zod';

import { migrate, sql } from './db.ts';
import { env } from './env.ts';
import { APPLE_ROOT_G3 } from './jws.ts';
import { devices } from './routes/devices.ts';
import { hook } from './routes/hook.ts';
import { pro } from './routes/pro.ts';
import { subscriptions } from './routes/subscriptions.ts';
import { sign, verify } from './svix.ts';
import { startWorker } from './worker.ts';

const app = new Hono();

app.use('*', bodyLimit({ maxSize: 256 * 1024 }));

// Fixed window per IP for open registration; the rest is behind a device key or a hook signature.
const hits = new Map<string, { n: number; at: number }>();
app.use('/v1/devices', async (c, next) => {
  if (c.req.method !== 'POST') return next();
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.at > 60_000) hits.set(ip, { n: 1, at: now });
  else if (++h.n > 10) return c.json({ error: 'rate_limited' }, 429);
  return next();
});

app.route('/v1/devices', devices);
app.route('/v1/subscriptions', subscriptions);
app.route('/hook', hook);
app.route('/', pro);

// Deploys only take traffic when this passes: the database answers (migrations included), webhook
// signature checking works, and the pinned Apple root used for purchase JWS is loadable and valid.
app.get('/health', async (c) => {
  const secret = 'whsec_' + Buffer.from('health-check-secret').toString('base64');
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = verify(secret, { id: 'h', timestamp: ts, signature: `v1,${sign(secret, 'h', ts, '{}')}` }, '{}');
  await sql`select 1 from purchases limit 1`;
  const root = new X509Certificate(APPLE_ROOT_G3);
  const jws = new Date() < new Date(root.validTo);
  const ok = signature && jws;
  return c.json({ ok, signature, jws, db: true }, ok ? 200 : 500);
});

app.onError((err, c) => {
  if (err instanceof ZodError) return c.json({ error: 'invalid', issues: err.issues }, 400);
  if (err instanceof SyntaxError) return c.json({ error: 'bad_json' }, 400);
  console.error(err);
  return c.json({ error: 'internal' }, 500);
});

await migrate();
await startWorker();
serve({ fetch: app.fetch, port: env.PORT }, (i) => console.log(`relay on :${i.port}`));
