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
