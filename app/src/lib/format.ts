import i18n from '@/i18n';

// Numbers follow the active locale: 12.480 · 98,6% in PT-BR, 12,480 · 98.6% in EN.
// Pass locale (from useLang) where the call must re-run on a language switch.
export function formatNumber(n: number, locale: string = i18n.language) {
  return new Intl.NumberFormat(locale).format(n);
}

export function formatPercent(fraction: number, opts: { signed?: boolean; locale?: string } = {}) {
  const s = new Intl.NumberFormat(opts.locale ?? i18n.language, {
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

// Relative only within a day ("há 5 min", "há 3 h"), then the date, per the brand's data format.
export function formatAgo(ms: number, now = Date.now()) {
  const min = Math.floor((now - ms) / 60_000);
  if (min < 1) return i18n.t('time.now');
  if (min < 60) return i18n.t('time.minutes', { count: min });
  if (min < 24 * 60) return i18n.t('time.hours', { count: Math.floor(min / 60) });
  return formatDay(ms);
}

// File sizes: "312 KB", "4,2 MB" (decimal separator of the active language).
export function formatBytes(b: number, locale: string = i18n.language) {
  if (b < 1024 * 1024) return `${formatNumber(Math.max(1, Math.round(b / 1024)), locale)} KB`;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(b / 1048576)} MB`;
}
