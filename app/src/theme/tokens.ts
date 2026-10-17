// Semantic tokens. Screens use the token name, never the hex.
// Source of truth: HANDOFF.md > Design > Tokens (same values as the canvas THEMES block).

export const palettes = {
  light: {
    bg: '#F5F5F2',
    surface: '#FFFFFF',
    border: '#E6E6E1',
    divider: '#EEEEEA',
    fill: '#E4E4DF',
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
