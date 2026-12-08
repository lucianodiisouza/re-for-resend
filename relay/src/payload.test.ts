import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { slimPayload, toTeamRef } from './payload.ts';

test('toTeamRef hashes a raw team id and keeps a hash', () => {
  const raw = '0b6a1c1e-1111-4222-8333-944445555666';
  assert.equal(toTeamRef(raw), createHash('sha256').update(raw).digest('hex'));
  const ref = 'a'.repeat(64);
  assert.equal(toTeamRef(ref), ref);
});

test('slimPayload keeps only what a push uses', () => {
  const p = slimPayload('email.bounced', {
    data: { to: ['a@x.com'], subject: 'Hi', email_id: 'e1', headers: [{ name: 'X', value: '1' }], tags: { a: 'b' }, bounce: { message: 'm' } },
  });
  assert.deepEqual(p, { type: 'email.bounced', data: { to: ['a@x.com'], subject: 'Hi', email_id: 'e1' } });
});

test('slimPayload keeps nothing of email.sent', () => {
  assert.deepEqual(slimPayload('email.sent', { data: { to: ['a@x.com'], subject: 'Hi' } }), { type: 'email.sent', data: {} });
});

test('slimPayload copes with a payload without data', () => {
  assert.deepEqual(slimPayload('domain.updated', {}), { type: 'domain.updated', data: {} });
});

test('slimPayload keeps a bounce class but never its message or diagnostic', () => {
  const p = slimPayload('email.bounced', {
    data: {
      email_id: 'e1',
      bounce: { type: 'Permanent', subType: 'General', message: 'a@x.com does not exist', diagnosticCode: ['smtp; 550 a@x.com'] },
    },
  });
  assert.deepEqual(p.data, { email_id: 'e1', bounce: { type: 'Permanent', subType: 'General' } });
  const odd = slimPayload('email.bounced', { data: { bounce: { type: 'a@x.com', subType: 'General' } } });
  assert.deepEqual(odd.data, {});
});

test('slimPayload drops a suppression message and keeps only the subject of an assigned thread', () => {
  const sup = slimPayload('email.suppressed', {
    data: { to: ['a@x.com'], subject: 'Hi', email_id: 'e1', suppressed: { message: 'a@x.com is suppressed', type: 'OnAccountSuppressionList' } },
  });
  assert.deepEqual(sup.data, { to: ['a@x.com'], subject: 'Hi', email_id: 'e1' });
  const as = slimPayload('inbox.thread.assigned', {
    data: {
      assignee_email: 'bo@x.com',
      assigned_by_email: 'ana@x.com',
      previous_assignee_email: null,
      inbox_id: 'i1',
      thread_id: 't1',
      thread: { id: 't1', subject: 'Help', folder: 'inbox', labels: ['bug'], read: false },
    },
  });
  assert.deepEqual(as.data, { inbox_id: 'i1', thread_id: 't1', assignee_email: 'bo@x.com', subject: 'Help' });
});
