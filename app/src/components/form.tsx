import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Creation screens are modal sheets: "Cancelar | Title | Action" on top, a scrolling form below.
export function Sheet({
  title,
  action,
  onAction,
  canAct = true,
  busy,
  children,
  footer,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  canAct?: boolean;
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  // iOS presents modals as a sheet below the status bar; Android shows them full screen.
  const top = Platform.OS === 'ios' ? 0 : insets.top;
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: t.bg, paddingTop: top }}>
      <View style={[styles.bar, { borderColor: t.divider }]}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={8} style={styles.barSide}>
          <Text color={t.muted}>{tr('form.cancel')}</Text>
        </Pressable>
        <Text variant="header" numberOfLines={1} style={styles.barTitle} accessibilityRole="header">
          {title}
        </Text>
        <View style={[styles.barSide, { alignItems: 'flex-end' }]}>
          {action &&
            (busy ? (
              <ActivityIndicator color={t.muted} />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !canAct }}
                disabled={!canAct}
                onPress={onAction}
                hitSlop={8}>
                <Text style={{ fontFamily: fonts.semibold }} color={canAct ? t.text : t.muted}>
                  {action}
                </Text>
              </Pressable>
            ))}
        </View>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[styles.body, { paddingBottom: (footer ? 16 : insets.bottom) + 24 }]}>
        {children}
      </ScrollView>
      {footer && (
        <View style={[styles.footer, { borderColor: t.divider, paddingBottom: insets.bottom + 12 }]}>{footer}</View>
      )}
    </KeyboardAvoidingView>
  );
}

export function Field({
  label,
  hint,
  error,
  mono,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string | null; mono?: boolean }) {
  const { t } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {!!label && <Text variant="section">{label}</Text>}
      <TextInput
        placeholderTextColor={t.muted}
        accessibilityLabel={label}
        maxFontSizeMultiplier={1.6}
        {...input}
        style={[
          styles.input,
          { backgroundColor: t.surface, borderColor: error ? t.warn : t.border, color: t.text },
          mono && { fontFamily: fonts.mono, fontSize: 14 },
          input.multiline && { minHeight: 140, textAlignVertical: 'top', paddingTop: 12 },
          input.style,
        ]}
      />
      {!!(error || hint) && (
        <Text variant="caption" color={error ? t.warn : t.muted}>
          {error || hint}
        </Text>
      )}
    </View>
  );
}

// One choice out of a few, as stacked rows with a radio mark (region, permission, domain, segment).
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  hint,
}: {
  label: string;
  options: readonly { value: T; label: string; meta?: string; sensitive?: boolean }[]; // sensitive: blur the label
  value: T | undefined;
  onChange: (v: T) => void;
  hint?: string;
}) {
  const { t } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="section">{label}</Text>
      <View accessibilityRole="radiogroup" style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        {options.map((o, n) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(o.value)}
              style={[
                styles.choice,
                n < options.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
              ]}>
              <View style={[styles.radio, { borderColor: on ? t.text : t.border }]}>
                {on && <View style={[styles.radioDot, { backgroundColor: t.text }]} />}
              </View>
              <Text style={{ flex: 1 }} numberOfLines={1} sensitive={o.sensitive}>
                {o.label}
              </Text>
              {!!o.meta && (
                <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                  {o.meta}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
      {!!hint && (
        <Text variant="caption" muted>
          {hint}
        </Text>
      )}
    </View>
  );
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export const isEmail = (s: string) => EMAIL.test(s.trim());

// "a@x.com, b@y.com" → ["a@x.com", "b@y.com"]; also accepts spaces and semicolons.
export function splitEmails(s: string) {
  return s
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  barSide: { width: 92, justifyContent: 'center', minHeight: 44 },
  barTitle: { flex: 1, textAlign: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 20, gap: 20 },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    minHeight: 46,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
