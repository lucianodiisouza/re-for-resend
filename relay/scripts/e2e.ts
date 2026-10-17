// End to end against a running relay (npm run dev) with EXPO_PUSH_URL pointing at the mock below:
// register a device, subscribe, connect the webhook, deliver signed events, and check the pushes.
import { createServer } from 'node:http';

import { sign } from '../src/svix.ts';

const RELAY = process.env.RELAY ?? 'http://localhost:8787';
const pushes: any[] = [];

const mock = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  if (req.url?.endsWith('/send')) {
    pushes.push(...JSON.parse(body));
    res.end(JSON.stringify({ data: [{ status: 'ok', id: `ticket-${pushes.length}` }] }));
  } else res.end(JSON.stringify({ data: {} }));
});
await new Promise<void>((r) => mock.listen(8790, r));

const j = async (path: string, init: RequestInit & { key?: string } = {}) => {
  const res = await fetch(RELAY + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.key ? { authorization: `Bearer ${init.key}` } : {}) },
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
};
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) process.exitCode = 1;
};

const dev = await j('/v1/devices', {
  method: 'POST',
  body: JSON.stringify({ platform: 'ios', locale: 'pt-BR', pushToken: 'ExponentPushToken[e2e-token]' }),
});
check(dev.status === 201, 'register device');
const key = `${dev.body.deviceId}.${dev.body.deviceKey}`;

check((await j('/v1/subscriptions', { key: `${dev.body.deviceId}.wrong` })).status === 401, 'wrong key is rejected');

const sub = await j('/v1/subscriptions', {
  method: 'POST',
  key,
  body: JSON.stringify({ teamRef: 'team_e2e', label: 'oprimo.dev', prefs: { bounceThreshold: 50 } }),
});
check(sub.status === 201 && sub.body.hookUrl.includes('/hook/'), 'subscribe returns a hook URL');
const hookPath = new URL(sub.body.hookUrl).pathname;
const secret = 'whsec_' + Buffer.from('e2e-signing-secret-0123456789').toString('base64');

const deliver = async (id: string, payload: unknown, sec = secret) => {
  const body = JSON.stringify(payload);
  const ts = String(Math.floor(Date.now() / 1000));
  return fetch(RELAY + hookPath, {
    method: 'POST',
    headers: { 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': `v1,${sign(sec, id, ts, body)}` },
    body,
  });
};

check((await deliver('m0', { type: 'email.bounced', data: {} })).status === 404, 'hook answers 404 before the secret is set');
const put = await j(`/v1/subscriptions/${sub.body.id}/webhook`, {
  method: 'PUT',
  key,
  body: JSON.stringify({ webhookId: 'wh_e2e', signingSecret: secret }),
});
check(put.status === 200, 'connect webhook secret');

const wrong = 'whsec_' + Buffer.from('another-secret-entirely-xx').toString('base64');
check((await deliver('m1', { type: 'email.bounced', data: {} }, wrong)).status === 401, 'bad signature is rejected');

// 20 sends + 2 bounces, delivered twice (retries) — bounces must alert once each, plus the 10% rate
// stays under the 50% threshold.
for (let i = 0; i < 20; i++) await deliver(`s${i}`, { type: 'email.sent', data: { to: ['x@y.com'] } });
const b = { type: 'email.bounced', data: { to: ['ana@x.com'], subject: 'Seu acesso', email_id: 'em_1' } };
check((await deliver('b1', b)).status === 200, 'signed bounce accepted');
await deliver('b1', b);
await deliver('b2', b);
await deliver('r1', { type: 'inbox.email.received', data: { from: 'Ana Lima <ana@x.com>', to: ['s@y.com'], subject: 'Ajuda' } });

console.log('waiting for the grouped push…');
await new Promise((r) => setTimeout(r, 20_000));
check(pushes.length === 1, `one grouped push (got ${pushes.length})`);
check(pushes[0]?.to === 'ExponentPushToken[e2e-token]', 'sent to the device token');
check(pushes[0]?.title === '3 alertas · oprimo.dev', `title: ${pushes[0]?.title}`);
check(pushes[0]?.body === '2 bounces · Email recebido', `body: ${pushes[0]?.body}`);

const list = await j('/v1/subscriptions', { key });
check(list.body[0]?.today.received === 3 && list.body[0]?.today.delivered === 3, `today counters ${JSON.stringify(list.body[0]?.today)}`);

const test = await j('/v1/devices/me/test', { method: 'POST', key });
check(test.status === 200 && pushes.at(-1)?.title === 'Alerta de teste', 'test alert');

check((await j('/v1/devices/me', { method: 'DELETE', key })).status === 204, 'delete my data');
check((await j('/v1/subscriptions', { key })).status === 401, 'device is gone');
mock.close();
