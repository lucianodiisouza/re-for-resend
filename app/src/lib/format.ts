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
