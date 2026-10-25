// End to end against a running relay (npm run dev) with EXPO_PUSH_URL pointing at the mock below:
// register a device, subscribe, connect the webhook, deliver signed events, and check the pushes.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

import { sign } from '../src/svix.ts';

const RELAY = process.env.RELAY ?? 'http://localhost:8787';
// Against a deployed relay the Expo mock is unreachable: push checks are skipped, webhook intake is still checked.
const local = new URL(RELAY).hostname === 'localhost';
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
const checkPush = (ok: boolean, what: string) => (local ? check(ok, what) : console.log(`skip ${what}`));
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

// Pro: the install starts the 7-day trial; a reinstall (new relay device, same install id) keeps it.
const installId = crypto.randomUUID();
const teamHash = createHash('sha256').update(`team_e2e_${installId}`).digest('hex');
check((await j('/v1/entitlement', { key })).status === 409, 'entitlement before install is 409');
const inst = await j('/v1/entitlement/install', { method: 'POST', key, body: JSON.stringify({ installId, teamHashes: [teamHash] }) });
check(inst.status === 200 && inst.body.status === 'trial' && inst.body.pro === true, `install starts the trial (${inst.body.status})`);
const days = (Date.parse(inst.body.trial.endsAt) - Date.parse(inst.body.trial.startedAt)) / 86_400_000;
check(days === 7, `trial is 7 days (${days})`);
const dev2 = await j('/v1/devices', { method: 'POST', body: JSON.stringify({ platform: 'ios', locale: 'en' }) });
const key2 = `${dev2.body.deviceId}.${dev2.body.deviceKey}`;
await new Promise((r) => setTimeout(r, 1100));
const again = await j('/v1/entitlement/install', { method: 'POST', key: key2, body: JSON.stringify({ installId, teamHashes: [] }) });
check(again.body.trial.startedAt === inst.body.trial.startedAt, 'reinstall keeps the trial start');
const dev3 = await j('/v1/devices', { method: 'POST', body: JSON.stringify({ platform: 'android', locale: 'en' }) });
const key3 = `${dev3.body.deviceId}.${dev3.body.deviceKey}`;
const other = await j('/v1/entitlement/install', {
  method: 'POST',
  key: key3,
  body: JSON.stringify({ installId: randomBytes(8).toString('hex'), teamHashes: [teamHash] }),
});
check(other.body.trial.startedAt === inst.body.trial.startedAt, 'another phone on the same team keeps the trial start');
const badApple = await j('/v1/purchases/apple', { method: 'POST', key, body: JSON.stringify({ signedTransaction: 'x'.repeat(40) }) });
check(badApple.status === 422 && badApple.body.error === 'invalid_transaction', 'forged Apple transaction is refused');
const notif = await fetch(RELAY + '/v1/store/apple/notifications', { method: 'POST', body: JSON.stringify({ signedPayload: 'a.b.c' }) });
check(notif.status === 400, 'unsigned Apple notification is refused');
check((await fetch(RELAY + '/v1/store/google/rtdn?token=nope', { method: 'POST', body: '{}' })).status === 401, 'RTDN without the secret is refused');
const freeSub = await j('/v1/subscriptions', { method: 'POST', key: key2, body: JSON.stringify({ teamRef: 'team_free' }) });
check(freeSub.body.rulesActive === true, 'trial device has rules active');
const dev4 = await j('/v1/devices', { method: 'POST', body: JSON.stringify({ platform: 'ios', locale: 'en' }) });
const noInstall = await j('/v1/subscriptions', { method: 'POST', key: `${dev4.body.deviceId}.${dev4.body.deviceKey}`, body: JSON.stringify({ teamRef: 'x' }) });
check(noInstall.status === 201 && noInstall.body.rulesActive === false, 'device without install or purchase has rules paused');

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
checkPush(pushes.length === 1, `one grouped push (got ${pushes.length})`);
checkPush(pushes[0]?.to === 'ExponentPushToken[e2e-token]', 'sent to the device token');
checkPush(pushes[0]?.title === '3 alertas · oprimo.dev', `title: ${pushes[0]?.title}`);
checkPush(pushes[0]?.body === '2 bounces · Email recebido', `body: ${pushes[0]?.body}`);

const list = await j('/v1/subscriptions', { key });
check(list.body[0]?.today.received === 3, `events received ${JSON.stringify(list.body[0]?.today)}`);
checkPush(list.body[0]?.today.delivered === 3, `pushes delivered ${JSON.stringify(list.body[0]?.today)}`);

const test = await j('/v1/devices/me/test', { method: 'POST', key });
checkPush(test.status === 200 && pushes.at(-1)?.title === 'Alerta de teste', 'test alert');

// On call: the next alert goes out at once, loud, without waiting for the grouping window.
await j(`/v1/subscriptions/${sub.body.id}`, {
  method: 'PATCH',
  key,
  body: JSON.stringify({ prefs: { ...sub.body.prefs, onCall: { enabled: true, until: null } } }),
});
const before = pushes.length;
await deliver('oc1', { type: 'email.complained', data: { to: ['bob@x.com'], subject: 'Promo', email_id: 'em_2' } });
await new Promise((r) => setTimeout(r, 5_000));
const oc = pushes[before];
checkPush(!!oc && oc.interruptionLevel === 'time-sensitive' && oc.channelId === 'oncall' && oc.data?.onCall === true, `on-call push is immediate and loud (${pushes.length - before})`);

check((await j('/v1/devices/me', { method: 'DELETE', key })).status === 204, 'delete my data');
check((await j('/v1/subscriptions', { key })).status === 401, 'device is gone');
mock.close();
