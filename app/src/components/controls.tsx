import { Search, X } from 'lucide-react-native';
import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { safeValue, track } from '@/lib/analytics';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Small building blocks shared by the list screens in Mais.

export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string; sensitive?: boolean }[]; // sensitive: blur the label
  value: T;
  onChange: (v: T) => void;
}) {
  const { t } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) track('filter_changed', { value: safeValue(o.value) });
              onChange(o.value);
            }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.chip, { backgroundColor: on ? t.selBg : t.surface, borderColor: on ? t.selBg : t.border }]}>
            <Text variant="secondary" color={on ? t.selFg : t.text} numberOfLines={1} sensitive={o.sensitive}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Pill({ label, fg, bg, caps }: { label: string; fg: string; bg: string; caps?: boolean }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text
        variant="caption"
        color={fg}
        numberOfLines={1}
        style={[
          { fontFamily: fonts.medium },
          caps && { fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase' },
        ]}>
        {label}
      </Text>
    </View>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder: string;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  // Once per screen visit, when the user starts typing: that search was used, never what was typed.
  const used = useRef(false);
  const change = (s: string) => {
    if (s && !used.current) {
      used.current = true;
      track('search_used');
    }
    onChange(s);
  };
  return (
    <View style={[styles.search, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Search size={18} color={t.muted} strokeWidth={2} />
      <TextInput
        value={value}
        onChangeText={change}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={[styles.input, { color: t.text }]}
        maxFontSizeMultiplier={1.6}
      />
      {!!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('emails.clear')}
          onPress={() => onChange('')}
          hitSlop={14}>
          <X size={16} color={t.muted} strokeWidth={2} />
        </Pressable>
      )}
    </View>
  );
}

export function Title({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="screenTitle" accessibilityRole="header">
        {title}
      </Text>
      {subtitle != null && (
        <Text variant="secondary" muted>
          {subtitle}
        </Text>
      )}
    </View>
  );
}

// Loading, error with retry, or an empty message, for a list that has nothing to show yet.
export function ListState({
  pending,
  error,
  onRetry,
  empty,
}: {
  pending?: boolean;
  error?: string | false;
  onRetry?: () => void;
  empty: string;
}) {
  const { t: tr } = useTranslation();
  if (pending) return <SkeletonList />;
  return (
    <View style={styles.empty}>
      <Text muted style={{ textAlign: 'center' }}>
        {error || empty}
      </Text>
      {!!error && onRetry && (
        <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={12}>
          <Text variant="bodyMedium">{tr('emails.retry')}</Text>
        </Pressable>
      )}
    </View>
  );
}

// Footer for a paged list that searches or filters on the device. While narrowed, the list stops
// loading pages on its own (a short filtered list would otherwise page through everything); instead it
// says how many rows were searched and offers the next page, so "no match" is never claimed for pages
// that were not loaded.
export function ListFooter({
  loading,
  narrowed,
  hasMore,
  searched,
  onLoadMore,
}: {
  loading: boolean;
  narrowed: boolean;
  hasMore: boolean;
  searched: number;
  onLoadMore: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  if (loading) return <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} />;
  if (!narrowed || !hasMore) return null;
  return (
    <View style={styles.footer}>
      <Text variant="caption" muted style={{ textAlign: 'center' }}>
        {tr('common.searched', { count: searched })}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onLoadMore}
        hitSlop={8}
        style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text variant="bodyMedium">{tr('common.loadMore')}</Text>
      </Pressable>
    </View>
  );
}

// Rows grouped in one rounded card inside a FlatList: each row draws its part of the border.
export function cardRow(t: { surface: string; border: string }, first: boolean, last: boolean) {
  return [
    styles.rowWrap,
    { backgroundColor: t.surface, borderColor: t.border },
    first && styles.rowFirst,
    last && styles.rowLast,
  ];
}

export function divider(t: { divider: string }, last: boolean) {
  return !last ? { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider } : undefined;
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  pill: { borderRadius: radius.chip, paddingHorizontal: 9, paddingVertical: 3 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 10 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 48, paddingHorizontal: 32 },
  footer: { alignItems: 'center', gap: 4, paddingTop: 16, paddingHorizontal: 32 },
  rowWrap: { marginHorizontal: 16, paddingHorizontal: 14, borderLeftWidth: 1, borderRightWidth: 1 },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  rowLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
});
