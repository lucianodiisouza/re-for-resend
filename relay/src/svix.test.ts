import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sign, verify } from './svix.ts';

const secret = 'whsec_' + Buffer.from('a-test-secret-of-some-length').toString('base64');
const now = Date.UTC(2026, 9, 17, 12);
const ts = String(now / 1000);
const body = '{"type":"email.bounced"}';
const sig = sign(secret, 'msg_1', ts, body);

test('accepts a valid signature', () => {
  assert.equal(verify(secret, { id: 'msg_1', timestamp: ts, signature: `v1,${sig}` }, body, now), true);
});

test('accepts one valid entry among several (secret rotation)', () => {
  assert.equal(verify(secret, { id: 'msg_1', timestamp: ts, signature: `v1,AAAA v1,${sig}` }, body, now), true);
});

test('rejects a tampered body, wrong id or old timestamp', () => {
  assert.equal(verify(secret, { id: 'msg_1', timestamp: ts, signature: `v1,${sig}` }, body + ' ', now), false);
  assert.equal(verify(secret, { id: 'msg_2', timestamp: ts, signature: `v1,${sig}` }, body, now), false);
  assert.equal(verify(secret, { id: 'msg_1', timestamp: ts, signature: `v1,${sig}` }, body, now + 10 * 60_000), false);
});

test('rejects missing headers and other versions', () => {
  assert.equal(verify(secret, { id: undefined, timestamp: ts, signature: `v1,${sig}` }, body, now), false);
  assert.equal(verify(secret, { id: 'msg_1', timestamp: ts, signature: `v2,${sig}` }, body, now), false);
});
