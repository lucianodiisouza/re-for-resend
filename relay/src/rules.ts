import type { Prefs } from './prefs.ts';

// Pure decisions: Pro gating, do not disturb windows, on-call, grouping and the bounce rate rule.

export const FREE_GROUP_S = 15;

// Without Pro (purchase or trial) only the event toggles apply. The advanced rules stay stored, so
// they come back as they were after a purchase.
export function effective(p: Prefs, pro: boolean): Prefs {
  if (pro) return p;
  return {
    ...p,
    bounceThreshold: null,
    dnd: { ...p.dnd, enabled: false },
    onCall: { enabled: false, until: null },
    grouping: { window: FREE_GROUP_S, byKind: false },
  };
}

export function onCall(p: Prefs, at = new Date()) {
  return p.onCall.enabled && (!p.onCall.until || at < new Date(p.onCall.until));
}

// How long a new alert waits before its push: none on call, else the grouping window.
export const groupDelay = (p: Prefs, at = new Date()) => (onCall(p, at) ? 0 : p.grouping.window);

// Most separate pushes one flush sends when grouping is off; anything past it is summarized in one.
export const MAX_SEPARATE = 5;

// How pending alerts split into pushes: one per alert when the window is 0 (or on call), one per kind
// with byKind, otherwise a single push.
export function batches<T extends { kind: string }>(rows: T[], p: Prefs, at = new Date()): T[][] {
  if (!rows.length) return [];
  if (p.grouping.window === 0 || onCall(p, at)) {
    const head = rows.slice(0, MAX_SEPARATE).map((r) => [r]);
    const rest = rows.slice(MAX_SEPARATE);
    return rest.length ? [...head, rest] : head;
  }
  if (p.grouping.byKind) {
    const by = new Map<string, T[]>();
    for (const r of rows) by.set(r.kind, [...(by.get(r.kind) ?? []), r]);
    return [...by.values()];
  }
  return [rows];
}

// Local wall-clock parts for a time zone, via Intl (no tz database of our own).
function local(at: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { day, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Inside the quiet window? Overnight windows (23:00–08:00) belong to the day they start.
export function inDnd(p: Prefs, at = new Date()) {
  const d = p.dnd;
  if (!d.enabled || onCall(p, at)) return false;
  const { day, minutes } = local(at, d.tz);
  const s = toMin(d.start);
  const e = toMin(d.end);
  if (s === e) return d.days.includes(day);
  if (s < e) return d.days.includes(day) && minutes >= s && minutes < e;
  if (minutes >= s) return d.days.includes(day);
  if (minutes < e) return d.days.includes((day + 6) % 7);
  return false;
}

// When the current quiet window ends: scans forward minute by minute (at most a day), which keeps
// DST and odd offsets correct without date math.
export function dndEnd(p: Prefs, at = new Date()) {
  let t = new Date(Math.floor(at.getTime() / 60_000) * 60_000);
  for (let i = 0; i < 24 * 60 + 1; i++) {
    t = new Date(t.getTime() + 60_000);
    if (!inDnd(p, t)) return t;
  }
  return t;
}

export const MIN_SAMPLE = 20;

// Alert when the last hour's bounce rate crosses the threshold, at most once an hour, and only with
// enough sends for the rate to mean something.
export function crossesThreshold(
  p: Prefs,
  sent: number,
  bounced: number,
  lastAlertAt: Date | null,
  now = new Date(),
) {
  if (p.bounceThreshold == null || sent < MIN_SAMPLE) return false;
  if (lastAlertAt && now.getTime() - lastAlertAt.getTime() < 3_600_000) return false;
  return (bounced / sent) * 100 >= p.bounceThreshold;
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

// Push payload for deep links and notification actions. Only ids, never addresses or subjects beyond the
// visible text. Actions are Pro: "suppress" on bounce/complaint pushes (all their email ids), "reply" on
// a push for a single received email.
export function pushData(batch: { kind: string; data: Record<string, unknown> }[], pro: boolean) {
  const last = batch.at(-1)!;
  const data: Record<string, unknown> = { kind: last.kind, count: batch.length };
  for (const k of ['emailId', 'domainId', 'inboxId', 'threadId', 'messageId']) {
    const v = str(last.data[k]);
    if (v) data[k] = v;
  }
  const suppressible = batch.every((i) => i.kind === 'bounce' || i.kind === 'complaint');
  // The app looks each id up with the user's token; 20 is plenty for one push and keeps the payload small.
  if (suppressible) data.emailIds = batch.map((i) => str(i.data.emailId)).filter(Boolean).slice(-20);
  let categoryId: 'suppress' | 'reply' | undefined;
  if (pro && suppressible && (data.emailIds as string[]).length) categoryId = 'suppress';
  if (pro && batch.length === 1 && last.kind === 'received' && data.messageId) categoryId = 'reply';
  return { categoryId, data };
}
