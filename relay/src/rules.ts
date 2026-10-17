import type { Prefs } from './prefs.ts';

// Pure decisions: do not disturb windows and the bounce rate rule.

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
  if (!d.enabled) return false;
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
