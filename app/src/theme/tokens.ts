// Semantic tokens. Screens use the token name, never the hex.
// Source of truth: HANDOFF.md > Design > Tokens (same values as the canvas THEMES block).

export const palettes = {
  light: {
    bg: '#F5F5F2',
    surface: '#FFFFFF',
    border: '#E6E6E1',
    divider: '#EEEEEA',
    fill: '#E4E4DF',
    // Switch knob when off (canvas: white on the light track, gray on the dark one).
    knobOff: '#FFFFFF',
    text: '#111113',
    muted: '#6B6B72',
    priBg: '#111113',
    priFg: '#E8FF59',
    selBg: '#111113',
    selFg: '#FFFFFF',
    hi: '#111113',
    ok: '#15803D',
    okBg: '#DCFCE7',
    info: '#1D4ED8',
    infoBg: '#DBEAFE',
    warn: '#C2410C',
    warnBg: '#FFEDD5',
    neutral: '#6B6B72',
    scrim: 'rgba(17,17,19,0.32)',
  },
  dark: {
    bg: '#0B0B0C',
    surface: '#151517',
    border: '#26262A',
    divider: '#1E1E21',
    fill: '#2E2E33',
    knobOff: '#9A9AA2',
    text: '#F2F2F0',
    muted: '#9A9AA2',
    priBg: '#E8FF59',
    priFg: '#0B0B0C',
    selBg: '#F2F2F0',
    selFg: '#0B0B0C',
    hi: '#E8FF59',
    ok: '#4ADE80',
    okBg: '#0F2417',
    info: '#60A5FA',
    infoBg: '#0F1D2E',
    warn: '#FB923C',
    warnBg: '#2A1A0E',
    neutral: '#A1A1AA',
    scrim: 'rgba(0,0,0,0.6)',
  },
} as const;

export type Scheme = keyof typeof palettes;
export type Palette = { [K in keyof (typeof palettes)['light']]: string };

// Brand mark keeps fixed colors in both themes.
export const brand = { ink: '#111113', lime: '#E8FF59', white: '#FFFFFF' } as const;

export const radius = { card: 16, metric: 18, button: 14, chip: 999, input: 12, iconButton: 12 } as const;

export const fonts = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
  mono: 'GeistMono_400Regular',
  monoMedium: 'GeistMono_500Medium',
} as const;

// Per-person avatar tones (Inbox). Same hue order in both themes so a sender keeps "their" color.
export const avatarTones = {
  light: ['#FDE2D3', '#DCE7FB', '#ECF7C2', '#EDE7F6', '#E6F4EA', '#F3EBDD'],
  dark: ['#3A2418', '#1B2840', '#2A3312', '#2A2238', '#17301F', '#33291A'],
} as const;

// Inbox labels have their own palette, apart from the status colors (a "Bug" label is not a bounce).
// Resend stores any #RRGGBB; the app shows the nearest entry here, so a label made on the dashboard
// still reads well in both themes. `api` is the hex the app sends when the user picks a color.
// Each theme pairs a chip text color with a tinted background (same model as the status tokens).
export const labelPalette = {
  pink: { api: '#E93D82', light: { fg: '#BE185D', bg: '#FCE7F3' }, dark: { fg: '#F472B6', bg: '#2D1220' } },
  red: { api: '#E5484D', light: { fg: '#B91C1C', bg: '#FEE2E2' }, dark: { fg: '#F87171', bg: '#2C1212' } },
  orange: { api: '#F76B15', light: { fg: '#C2410C', bg: '#FFEDD5' }, dark: { fg: '#FB923C', bg: '#2A1A0E' } },
  amber: { api: '#FFB224', light: { fg: '#A16207', bg: '#FEF3C7' }, dark: { fg: '#FBBF24', bg: '#2A2008' } },
  green: { api: '#46A758', light: { fg: '#15803D', bg: '#DCFCE7' }, dark: { fg: '#4ADE80', bg: '#0F2417' } },
  teal: { api: '#12A594', light: { fg: '#0F766E', bg: '#CCFBF1' }, dark: { fg: '#2DD4BF', bg: '#0B2623' } },
  blue: { api: '#0090FF', light: { fg: '#1D4ED8', bg: '#DBEAFE' }, dark: { fg: '#60A5FA', bg: '#0F1D2E' } },
  violet: { api: '#8E4EC6', light: { fg: '#6D28D9', bg: '#EDE9FE' }, dark: { fg: '#A78BFA', bg: '#1E1631' } },
  gray: { api: '#8D8D86', light: { fg: '#52525B', bg: '#E4E4E7' }, dark: { fg: '#A1A1AA', bg: '#26262A' } },
} as const;

export type LabelTone = keyof typeof labelPalette;
export const labelTones = Object.keys(labelPalette) as LabelTone[];

function hsl(hex: string) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

const hues = labelTones.filter((k) => k !== 'gray').map((k) => [k, hsl(labelPalette[k].api).h] as const);

// The palette entry for a color from the API: an exact match first, then the nearest hue. Greys,
// near-black and near-white (and anything unreadable) fall to gray.
export function labelTone(color: string | null | undefined): LabelTone {
  if (!color || !/^#?[0-9a-f]{6}$/i.test(color)) return 'gray';
  const up = (color.startsWith('#') ? color : `#${color}`).toUpperCase();
  const exact = labelTones.find((k) => labelPalette[k].api === up);
  if (exact) return exact;
  const { h, s, l } = hsl(up);
  if (s < 0.18 || l < 0.12 || l > 0.94) return 'gray';
  let best: LabelTone = 'gray';
  let gap = 360;
  for (const [k, kh] of hues) {
    const d = Math.min(Math.abs(h - kh), 360 - Math.abs(h - kh));
    if (d < gap) [best, gap] = [k, d];
  }
  return best;
}
