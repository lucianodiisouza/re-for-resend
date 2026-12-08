import type { WebhookEventStatus } from '@/api/resend';
import { daysAgo, formatDay } from '@/lib/format';
import type { Palette } from '@/theme/tokens';

export function eventColor(t: Palette, s: WebhookEventStatus) {
  if (s === 'success') return { fg: t.ok, bg: t.okBg };
  if (s === 'failed') return { fg: t.warn, bg: t.warnBg };
  if (s === 'attempting') return { fg: t.info, bg: t.infoBg };
  return { fg: t.neutral, bg: t.fill };
}

// Seconds matter when matching a delivery to the consumer's own logs: 22:41:07.
export function clock(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  const time = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  return daysAgo(ms) === 0 ? time : `${formatDay(ms)} · ${time}`;
}
