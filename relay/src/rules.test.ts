import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readPrefs } from './prefs.ts';
import { crossesThreshold, dndEnd, inDnd } from './rules.ts';

const p = readPrefs({ dnd: { enabled: true, start: '23:00', end: '08:00', tz: 'America/Sao_Paulo' }, bounceThreshold: 2 });
// São Paulo is UTC-3.
const at = (iso: string) => new Date(iso);

test('overnight window holds from 23:00 to 08:00 local', () => {
  assert.equal(inDnd(p, at('2026-10-17T02:30:00Z')), true); // 23:30
  assert.equal(inDnd(p, at('2026-10-17T10:59:00Z')), true); // 07:59
  assert.equal(inDnd(p, at('2026-10-17T11:00:00Z')), false); // 08:00
  assert.equal(inDnd(p, at('2026-10-17T15:00:00Z')), false); // 12:00
});

test('days: the early morning belongs to the night it started', () => {
  const weekdays = readPrefs({ dnd: { enabled: true, start: '23:00', end: '08:00', tz: 'UTC', days: [5] } }); // Friday nights
  assert.equal(inDnd(weekdays, at('2026-10-16T23:30:00Z')), true); // Fri 23:30
  assert.equal(inDnd(weekdays, at('2026-10-17T07:00:00Z')), true); // Sat 07:00, still Friday's night
  assert.equal(inDnd(weekdays, at('2026-10-17T23:30:00Z')), false); // Sat 23:30
});

test('disabled never holds', () => {
  assert.equal(inDnd(readPrefs({}), at('2026-10-17T02:30:00Z')), false);
});

test('window end is the first minute outside it', () => {
  assert.equal(dndEnd(p, at('2026-10-17T02:30:00Z')).toISOString(), '2026-10-17T11:00:00.000Z');
});

test('threshold needs a sample, the rate, and an hour since the last alert', () => {
  const now = at('2026-10-17T12:00:00Z');
  assert.equal(crossesThreshold(p, 10, 5, null, now), false); // too few sends
  assert.equal(crossesThreshold(p, 100, 1, null, now), false); // 1%
  assert.equal(crossesThreshold(p, 100, 2, null, now), true); // 2%
  assert.equal(crossesThreshold(p, 100, 5, at('2026-10-17T11:30:00Z'), now), false); // alerted 30 min ago
  assert.equal(crossesThreshold(readPrefs({}), 100, 50, null, now), false); // rule off
});

import { batches, effective, groupDelay, MAX_SEPARATE, onCall } from './rules.ts';

const pro = readPrefs({
  bounceThreshold: 2,
  dnd: { enabled: true, start: '00:00', end: '00:00', tz: 'UTC' }, // quiet all day
  onCall: { enabled: true, until: '2026-10-17T18:00:00Z' },
  grouping: { window: 120, byKind: true },
});

test('without Pro only the event toggles apply; the stored rules are untouched', () => {
  const free = effective(pro, false);
  assert.equal(free.bounceThreshold, null);
  assert.equal(free.dnd.enabled, false);
  assert.equal(free.onCall.enabled, false);
  assert.deepEqual(free.grouping, { window: 15, byKind: false });
  assert.equal(free.events['email.bounced'], true);
  assert.equal(pro.bounceThreshold, 2);
  assert.equal(effective(pro, true), pro);
  assert.equal(crossesThreshold(free, 100, 50, null, at('2026-10-17T12:00:00Z')), false);
});

test('on call overrides do not disturb and grouping, until it ends', () => {
  const during = at('2026-10-17T12:00:00Z');
  const after = at('2026-10-17T18:00:00Z');
  assert.equal(onCall(pro, during), true);
  assert.equal(inDnd(pro, during), false);
  assert.equal(groupDelay(pro, during), 0);
  assert.equal(onCall(pro, after), false);
  assert.equal(inDnd(pro, after), true);
  assert.equal(groupDelay(pro, after), 120);
  assert.equal(onCall(readPrefs({ onCall: { enabled: true } }), after), true); // no end
});

test('grouping: one push, one per kind, or one per alert with a cap', () => {
  const rows = [{ kind: 'bounce' }, { kind: 'received' }, { kind: 'bounce' }];
  const later = at('2026-10-17T19:00:00Z');
  assert.deepEqual(batches(rows, readPrefs({}), later), [rows]);
  assert.deepEqual(batches(rows, pro, later), [[rows[0], rows[2]], [rows[1]]]);
  const each = readPrefs({ grouping: { window: 0 } });
  assert.equal(batches(rows, each, later).length, 3);
  const many = Array.from({ length: MAX_SEPARATE + 3 }, () => ({ kind: 'bounce' }));
  const out = batches(many, each, later);
  assert.equal(out.length, MAX_SEPARATE + 1);
  assert.equal(out.at(-1)!.length, 3);
  assert.deepEqual(batches([], each, later), []);
});

import { pushData } from './rules.ts';

test('push data: ids for deep links, actions only for Pro', () => {
  const b = (id: string) => ({ kind: 'bounce', data: { to: ['a@x.com'], subject: 'Oi', emailId: id } });
  const r = { kind: 'received', data: { from: 'a@x.com', inboxId: 'ib_1', threadId: 'th_1', messageId: 'em_9' } };
  assert.deepEqual(pushData([b('e1'), b('e2')], true), {
    categoryId: 'suppress',
    data: { kind: 'bounce', count: 2, emailId: 'e2', emailIds: ['e1', 'e2'] },
  });
  assert.equal(pushData([b('e1')], false).categoryId, undefined);
  assert.equal(pushData([r], true).categoryId, 'reply');
  assert.deepEqual(pushData([r], true).data, { kind: 'received', count: 1, inboxId: 'ib_1', threadId: 'th_1', messageId: 'em_9' });
  assert.equal(pushData([r, r], true).categoryId, undefined);
  assert.equal(pushData([b('e1'), r], true).categoryId, undefined);
});

test('push data: at most the 20 latest email ids', () => {
  const many = Array.from({ length: 25 }, (_, n) => ({ kind: 'bounce', data: { emailId: `e${n}` } }));
  const ids = pushData(many, true).data.emailIds as string[];
  assert.equal(ids.length, 20);
  assert.equal(ids[0], 'e5');
  assert.equal(ids.at(-1), 'e24');
});
