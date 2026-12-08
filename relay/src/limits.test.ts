import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkQuota, clientIp, EventTally, HookCache, RateLimiter } from './limits.ts';

const clock = (start = 0) => {
  const c = { t: start, now: () => c.t };
  return c;
};

test('rate limiter lets the limit through, then refuses with retry-after until the window ends', () => {
  const c = clock(1_000);
  const r = new RateLimiter(3, 60_000, c.now);
  for (let i = 0; i < 3; i++) assert.deepEqual(r.take('a'), { ok: true });
  assert.deepEqual(r.take('a'), { ok: false, retryAfter: 60 });
  c.t += 45_500;
  assert.deepEqual(r.take('a'), { ok: false, retryAfter: 15 });
  c.t = 1_000 + 60_000;
  assert.deepEqual(r.take('a'), { ok: true });
});

test('rate limiter keeps keys apart', () => {
  const r = new RateLimiter(1, 60_000, clock().now);
  assert.equal(r.take('a').ok, true);
  assert.equal(r.take('a').ok, false);
  assert.equal(r.take('b').ok, true);
});

test('a limit of 0 turns the limiter off', () => {
  const r = new RateLimiter(0, 60_000, clock().now);
  for (let i = 0; i < 1000; i++) assert.equal(r.take('a').ok, true);
  assert.equal(r.size, 0);
});

test('rate limiter sweeps expired windows once it holds too many keys', () => {
  const c = clock();
  const r = new RateLimiter(1, 1_000, c.now, 3);
  for (const k of ['a', 'b', 'c']) r.take(k);
  c.t = 2_000;
  r.take('d');
  assert.equal(r.size, 1);
});

test('client ip is taken from the trusted end of X-Forwarded-For', () => {
  // A client can send any X-Forwarded-For; the proxy appends the address it really saw.
  assert.equal(clientIp('6.6.6.6, 203.0.113.9', '10.0.0.2', 1), '203.0.113.9');
  assert.equal(clientIp('6.6.6.6, 203.0.113.9, 10.0.0.5', '10.0.0.2', 2), '203.0.113.9');
  assert.equal(clientIp('203.0.113.9', '10.0.0.2', 3), '203.0.113.9');
  assert.equal(clientIp(undefined, '10.0.0.2', 1), '10.0.0.2');
  assert.equal(clientIp('6.6.6.6', '10.0.0.2', 0), '10.0.0.2');
  assert.equal(clientIp(undefined, undefined, 0), 'unknown');
});

test('quota: updating an existing team is always allowed', () => {
  const q = { maxSubscriptionsPerDevice: 2, maxDevicesPerTeam: 2 };
  assert.equal(checkQuota(q, { exists: true, deviceSubs: 9, teamDevices: 9 }), null);
});

test('quota: subscriptions per device', () => {
  const q = { maxSubscriptionsPerDevice: 2, maxDevicesPerTeam: 20 };
  assert.equal(checkQuota(q, { exists: false, deviceSubs: 1, teamDevices: 0 }), null);
  assert.deepEqual(checkQuota(q, { exists: false, deviceSubs: 2, teamDevices: 0 }), {
    status: 409,
    error: 'too_many_subscriptions',
    limit: 2,
  });
});

test('quota: devices per team', () => {
  const q = { maxSubscriptionsPerDevice: 10, maxDevicesPerTeam: 3 };
  assert.equal(checkQuota(q, { exists: false, deviceSubs: 0, teamDevices: 2 }), null);
  assert.deepEqual(checkQuota(q, { exists: false, deviceSubs: 0, teamDevices: 3 }), {
    status: 409,
    error: 'too_many_devices_for_team',
    limit: 3,
  });
});

test('quota: 0 turns a quota off', () => {
  const q = { maxSubscriptionsPerDevice: 0, maxDevicesPerTeam: 0 };
  assert.equal(checkQuota(q, { exists: false, deviceSubs: 1e6, teamDevices: 1e6 }), null);
});

test('event tally: dropped events keep the bounce rate inputs and count as dropped', () => {
  const t = new EventTally();
  for (const type of ['email.sent', 'email.sent', 'email.bounced', 'inbox.email.received']) t.drop('s1', type);
  t.drop('s2', 'domain.updated');
  assert.deepEqual(t.drain(), [
    ['s1', { sent: 2, bounced: 1, dropped: 4 }],
    ['s2', { sent: 0, bounced: 0, dropped: 1 }],
  ]);
  assert.deepEqual(t.drain(), []);
});

test('event tally: accepted email.sent is counted; other accepted events only mark the subscription', () => {
  const t = new EventTally();
  t.accept('s1', 'email.sent');
  t.accept('s1', 'email.sent');
  // An accepted bounce goes through the worker, which counts it there.
  t.accept('s1', 'email.bounced');
  t.accept('s2', 'inbox.email.received');
  t.drop('s1', 'email.sent');
  assert.deepEqual(t.drain(), [
    ['s1', { sent: 3, bounced: 0, dropped: 1 }],
    ['s2', { sent: 0, bounced: 0, dropped: 0 }],
  ]);
});

test('hook cache: entries expire, can be dropped, and the oldest goes when full', () => {
  const c = clock();
  const h = new HookCache(30_000, 2, c.now);
  h.set('a', { id: '1', secret: 'x' });
  assert.deepEqual(h.get('a'), { id: '1', secret: 'x' });
  c.t = 30_000;
  assert.equal(h.get('a'), undefined);
  h.set('a', { id: '1', secret: 'x' });
  h.set('b', { id: '2', secret: 'y' });
  h.set('c', { id: '3', secret: 'z' });
  assert.equal(h.size, 2);
  assert.equal(h.get('a'), undefined);
  h.delete('b');
  assert.equal(h.get('b'), undefined);
  assert.deepEqual(h.get('c'), { id: '3', secret: 'z' });
});

test('hook cache: a ttl of 0 turns it off', () => {
  const h = new HookCache(0, 10, clock().now);
  h.set('a', { id: '1', secret: 'x' });
  assert.equal(h.get('a'), undefined);
});
