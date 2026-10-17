import { Text as RNText, type TextProps, type TextStyle } from 'react-native';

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

type Props = TextProps & { variant?: TextVariant; color?: string; muted?: boolean };

export function Text({ variant = 'body', color, muted, style, ...rest }: Props) {
  const { t } = useTheme();
  const isSection = variant === 'section';
  return (
    <RNText
      {...rest}
      maxFontSizeMultiplier={1.6}
      style={[variants[variant], { color: color ?? (muted || isSection ? t.muted : t.text) }, style]}
    />
  );
}
