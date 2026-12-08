import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { ZodError } from 'zod';

import { migrate, sql } from './db.ts';
import { tooMany } from './auth.ts';
import { env } from './env.ts';
import { clientIp, RateLimiter } from './limits.ts';
import { devices } from './routes/devices.ts';
import { flushTally, hook, startTallyFlush } from './routes/hook.ts';
import { legacy } from './routes/legacy.ts';
import { subscriptions } from './routes/subscriptions.ts';
import { sign, verify } from './svix.ts';
import { startWorker } from './worker.ts';

const app = new Hono();

app.use('*', bodyLimit({ maxSize: 256 * 1024 }));

// Open registration is limited per client IP. Everything else is behind a device key (limited per
// device in auth.ts) or a hook signature (limited per hook in routes/hook.ts).
const registrations = new RateLimiter(env.LIMIT_REGISTER_PER_MIN, 60_000);
app.use('/v1/devices', async (c, next) => {
  if (c.req.method !== 'POST') return next();
  let socket: string | undefined;
  try {
    socket = getConnInfo(c).remote.address;
  } catch {}
  const t = registrations.take(clientIp(c.req.header('x-forwarded-for'), socket, env.TRUSTED_PROXY_HOPS));
  if (!t.ok) return tooMany(c, t.retryAfter);
  return next();
});

app.route('/v1/devices', devices);
app.route('/v1/subscriptions', subscriptions);
app.route('/hook', hook);
app.route('/', legacy);

// Deploys only take traffic when this passes: the database answers (migrations included) and webhook
// signature checking works.
app.get('/health', async (c) => {
  const secret = 'whsec_' + Buffer.from('health-check-secret').toString('base64');
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = verify(secret, { id: 'h', timestamp: ts, signature: `v1,${sign(secret, 'h', ts, '{}')}` }, '{}');
  await sql`select 1 from subscriptions limit 1`;
  return c.json({ ok: signature, signature, db: true }, signature ? 200 : 500);
});

app.onError((err, c) => {
  if (err instanceof ZodError) return c.json({ error: 'invalid', issues: err.issues }, 400);
  if (err instanceof SyntaxError) return c.json({ error: 'bad_json' }, 400);
  console.error(err);
  return c.json({ error: 'internal' }, 500);
});

await migrate();
await startWorker();
startTallyFlush();
serve({ fetch: app.fetch, port: env.PORT }, (i) => console.log(`relay on :${i.port}`));

// A deploy stops the old container with SIGTERM: write out the counts kept in memory before exiting.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void flushTally().finally(() => process.exit(0));
  });
}
