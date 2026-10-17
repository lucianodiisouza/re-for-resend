import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { Text } from '@/components/text';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// One-field dialog for quick edits (rename, create by name, add an address). Alert.prompt is iOS-only.
export function Prompt({
  visible,
  title,
  message,
  initial = '',
  action,
  busy,
  validate,
  onSubmit,
  onClose,
  input,
}: {
  visible: boolean;
  title: string;
  message?: string;
  initial?: string;
  action: string;
  busy?: boolean;
  validate?: (v: string) => boolean;
  onSubmit: (v: string) => void;
  onClose: () => void;
  input?: TextInputProps;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [value, setValue] = useState(initial);
  const ok = value.trim().length > 0 && (validate ? validate(value.trim()) : true);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onShow={() => setValue(initial)}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.scrim, { backgroundColor: t.scrim }]}>
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text variant="header">{title}</Text>
          {!!message && (
            <Text variant="secondary" muted>
              {message}
            </Text>
          )}
          <TextInput
            value={value}
            onChangeText={setValue}
            autoFocus
            placeholderTextColor={t.muted}
            onSubmitEditing={() => ok && onSubmit(value.trim())}
            returnKeyType="done"
            maxFontSizeMultiplier={1.6}
            {...input}
            style={[styles.input, { borderColor: t.border, color: t.text, backgroundColor: t.bg }]}
          />
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8} style={styles.btn}>
              <Text muted>{tr('form.cancel')}</Text>
            </Pressable>
            {busy ? (
              <ActivityIndicator color={t.muted} style={styles.btn} />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !ok }}
                disabled={!ok}
                onPress={() => onSubmit(value.trim())}
                hitSlop={8}
                style={styles.btn}>
                <Text style={{ fontFamily: fonts.semibold }} color={ok ? t.text : t.muted}>
                  {action}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { borderWidth: 1, borderRadius: radius.card, padding: 18, gap: 12 },
  input: {
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    minHeight: 46,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  btn: { minHeight: 40, justifyContent: 'center' },
});
