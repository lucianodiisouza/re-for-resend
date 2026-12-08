import { Text as RNText, type TextProps, type TextStyle } from 'react-native';

import { stripBidiChildren } from '@/lib/bidi';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

// Type scale from HANDOFF.md > Marca > Tipografia.
const variants = {
  screenTitle: { fontFamily: fonts.semibold, fontSize: 28, letterSpacing: -0.56 },
  detailTitle: { fontFamily: fonts.semibold, fontSize: 24, letterSpacing: -0.4 },
  header: { fontFamily: fonts.semibold, fontSize: 17 },
  body: { fontFamily: fonts.regular, fontSize: 15 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15 },
  secondary: { fontFamily: fonts.regular, fontSize: 13 },
  caption: { fontFamily: fonts.regular, fontSize: 12 },
  section: { fontFamily: fonts.regular, fontSize: 12, letterSpacing: 0.72, textTransform: 'uppercase' },
  tab: { fontFamily: fonts.medium, fontSize: 11 },
  metric: { fontFamily: fonts.monoMedium, fontSize: 34, letterSpacing: -0.68 },
  data: { fontFamily: fonts.mono, fontSize: 13 },
  dataLarge: { fontFamily: fonts.mono, fontSize: 17 },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof variants;

// `sensitive`: blurred while privacy mode is on (lib/privacy). Bidi control characters are dropped from
// every string shown (lib/bidi): they let a subject or file name pass for something else.
type Props = TextProps & { variant?: TextVariant; color?: string; muted?: boolean; sensitive?: boolean };

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export function Text({ variant = 'body', color, muted, sensitive, style, children, ...props }: Props) {
  const { t } = useTheme();
  const rest = { ...props, children: stripBidiChildren(children) };
  const privacy = usePrivacy();
  const isSection = variant === 'section';
  const fg = color ?? (muted || isSection ? t.muted : t.text);
  const blur = privacy && (sensitive || (typeof rest.children === 'string' && EMAIL.test(rest.children)));
  const base = [variants[variant], { color: fg }, style];
  if (blur) {
    // Redacted: an inner span paints a bar exactly as long as the text, and the glyphs go transparent,
    // so the layout does not move.
    return (
      <RNText {...rest} maxFontSizeMultiplier={1.6} style={[base, { color: 'transparent' }]}>
        <RNText style={{ backgroundColor: t.fill }}>{rest.children}</RNText>
      </RNText>
    );
  }
  return <RNText {...rest} maxFontSizeMultiplier={1.6} style={base} />;
}
