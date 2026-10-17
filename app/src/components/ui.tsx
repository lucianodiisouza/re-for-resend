import type { ReactElement, ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type RefreshControlProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { safeValue, track } from '@/lib/analytics';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

export function Screen({
  children,
  scroll = true,
  refreshControl,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const content = { paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 24, gap: 20 };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: t.bg }, content]}>{children}</View>;
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={content} refreshControl={refreshControl}>
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, metric }: { children: ReactNode; style?: ViewStyle; metric?: boolean }) {
  const { t } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.surface,
          borderColor: t.border,
          borderWidth: 1,
          borderRadius: metric ? radius.metric : radius.card,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
}: {
  label: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary';
}) {
  const { t } = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? { backgroundColor: t.priBg } : { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1 },
        pressed && { opacity: 0.8 },
      ]}>
      <Text
        style={{ fontFamily: primary ? fonts.semibold : fonts.medium }}
        color={primary ? t.priFg : t.text}
        numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

// Segmented control (period 24h/7d/30d, theme, language).
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  stretch,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  stretch?: boolean;
}) {
  const { t } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      style={[
        styles.segmented,
        { backgroundColor: t.surface, borderColor: t.border },
        stretch && { alignSelf: 'stretch' },
      ]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              if (!on) track('segment_changed', { value: safeValue(o.value) });
              onChange(o.value);
            }}
            hitSlop={6}
            style={[styles.segment, stretch && { flex: 1 }, on && { backgroundColor: t.selBg }]}>
            <Text variant="secondary" color={on ? t.selFg : t.muted} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  segmented: { flexDirection: 'row', gap: 4, borderWidth: 1, borderRadius: 10, padding: 3 },
  segment: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 7, alignItems: 'center' },
});
