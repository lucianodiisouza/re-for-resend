// Load test for webhook intake, against a local relay started with the limits off:
//   LIMIT_REGISTER_PER_MIN=0 LIMIT_DEVICE_PER_MIN=0 LIMIT_HOOK_EVENTS_PER_MIN=0 npm run dev
//   npx tsx --env-file=.env scripts/load.ts
// It registers SUBS devices with one team each, then posts signed events to their hooks for SECONDS,
// CONCURRENCY at a time: mostly email.sent, as real traffic is. It reports intake throughput and latency,
// then how long the worker takes to drain what was queued, and checks every email.sent was counted.
import postgres from 'postgres';

import { sign } from '../src/svix.ts';

const RELAY = process.env.RELAY ?? 'http://localhost:8787';
const SUBS = Number(process.env.SUBS ?? 200);
const SECONDS = Number(process.env.SECONDS ?? 20);
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 64);
const SENT_SHARE = Number(process.env.SENT_SHARE ?? 0.95);

const sql = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const run = Date.now().toString(36);
const secret = 'whsec_' + Buffer.from(`load-test-secret-${run}`).toString('base64');

const j = async (path: string, init: RequestInit & { key?: string } = {}) => {
  const res = await fetch(RELAY + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.key ? { authorization: `Bearer ${init.key}` } : {}) },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<any>;
};

console.log(`setup: ${SUBS} devices and subscriptions`);
const hooks: { path: string; id: string }[] = [];
for (let i = 0; i < SUBS; i += 20) {
  await Promise.all(
    Array.from({ length: Math.min(20, SUBS - i) }, async (_, k) => {
      const dev = await j('/v1/devices', { method: 'POST', body: JSON.stringify({ platform: 'ios', locale: 'en' }) });
      const key = `${dev.deviceId}.${dev.deviceKey}`;
      const sub = await j('/v1/subscriptions', { method: 'POST', key, body: JSON.stringify({ teamRef: `load_${run}_${i + k}` }) });
      await j(`/v1/subscriptions/${sub.id}/webhook`, { method: 'PUT', key, body: JSON.stringify({ webhookId: 'wh_load', signingSecret: secret }) });
      hooks.push({ path: new URL(sub.hookUrl).pathname, id: sub.id });
    }),
  );
}

const latencies: number[] = [];
const statuses = new Map<number, number>();
let sent = 0;
let seq = 0;
const end = Date.now() + SECONDS * 1000;

async function worker() {
  while (Date.now() < end) {
    const h = hooks[Math.floor(Math.random() * hooks.length)]!;
    const isSent = Math.random() < SENT_SHARE;
    const type = isSent ? 'email.sent' : Math.random() < 0.5 ? 'email.bounced' : 'inbox.email.received';
    const id = `msg_${run}_${seq++}`;
    const body = JSON.stringify({
      type,
      created_at: new Date().toISOString(),
      data: { email_id: id, from: 'App <app@example.com>', to: ['someone@example.org'], subject: 'Load test', bounce: { type: 'Permanent', subType: 'General' } },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const t0 = performance.now();
    const res = await fetch(RELAY + h.path, {
      method: 'POST',
      headers: { 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': `v1,${sign(secret, id, ts, body)}` },
      body,
    });
    await res.arrayBuffer();
    latencies.push(performance.now() - t0);
    statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
    if (isSent && res.ok) sent++;
  }
}

console.log(`load: ${SECONDS}s, ${CONCURRENCY} at a time, ${Math.round(SENT_SHARE * 100)}% email.sent`);
const started = Date.now();
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const elapsed = (Date.now() - started) / 1000;
const done = Date.now();

latencies.sort((a, b) => a - b);
const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))]!.toFixed(1);
console.log(`requests: ${latencies.length} in ${elapsed.toFixed(1)}s = ${Math.round(latencies.length / elapsed)}/s`);
console.log(`status: ${[...statuses].map(([s, n]) => `${s}×${n}`).join(' ')}`);
console.log(`latency ms: p50 ${pct(50)} · p95 ${pct(95)} · p99 ${pct(99)} · max ${pct(100)}`);

// Drain: events still unprocessed for these subscriptions, and email.sent counted in the bounce counters.
const ids = hooks.map((h) => h.id);
let backlog = 0;
for (;;) {
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from events where subscription_id in ${sql(ids)} and processed_at is null`;
  backlog = r!.n;
  if (!backlog || Date.now() - done > 600_000) break;
  await new Promise((r) => setTimeout(r, 500));
}
const drain = (Date.now() - done) / 1000;
await new Promise((r) => setTimeout(r, 6_000)); // the in-memory tally is written every 5 s
const [c] = await sql<{ sent: number }[]>`select coalesce(sum(sent), 0)::int as sent from counters where subscription_id in ${sql(ids)}`;
const [e] = await sql<{ n: number }[]>`select count(*)::int as n from events where subscription_id in ${sql(ids)}`;
console.log(`worker: queue drained ${backlog ? 'NOT ' : ''}${drain.toFixed(1)}s after the load ended`);
console.log(`stored event rows: ${e!.n}`);
console.log(`email.sent: ${sent} accepted, ${c!.sent} counted${c!.sent === sent ? '' : ' (MISMATCH)'}`);
await sql.end();
