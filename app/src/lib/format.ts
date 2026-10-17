import i18n from '@/i18n';

// Numbers follow the active locale: 12.480 · 98,6% in PT-BR, 12,480 · 98.6% in EN.
export function formatNumber(n: number) {
  return new Intl.NumberFormat(i18n.language).format(n);
}

export function formatPercent(fraction: number, opts: { signed?: boolean } = {}) {
  const s = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(fraction);
  // Hermes ignores signDisplay, so the plus sign is added by hand.
  return opts.signed && fraction > 0 ? `+${s}` : s;
}

// 24h clock in the device timezone: 22:31.
export function formatTime(ms: number) {
  return new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);
}

// Full date without the year when it is the current one: "3 de abr." / "Apr 3".
export function formatDay(ms: number) {
  const sameYear = new Date(ms).getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(ms);
}

export function formatDateTime(ms: number) {
  return `${formatDay(ms)} · ${formatTime(ms)}`;
}

// Days between the local calendar dates of ms and now (0 today, 1 yesterday).
export function daysAgo(ms: number) {
  const d = new Date(ms);
  const n = new Date();
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return Math.round((b - a) / 86_400_000);
}
