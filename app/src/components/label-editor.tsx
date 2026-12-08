import { Check } from 'lucide-react-native';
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
} from 'react-native';

import { Text } from '@/components/text';
import { useTheme } from '@/theme/theme';
import { fonts, labelPalette, labelTone, labelTones, radius, type LabelTone } from '@/theme/tokens';

// Create or edit a label: name plus a color from the label palette. `initial` set = edit mode, which
// also offers Delete. The color sent to the API is the palette entry's hex.
export function LabelEditor({
  visible,
  initial,
  suggested = 'blue',
  busy,
  onSubmit,
  onDelete,
  onClose,
}: {
  visible: boolean;
  initial?: { name: string; color: string };
  suggested?: LabelTone;
  busy?: boolean;
  onSubmit: (v: { name: string; color: string; tone: LabelTone }) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { t, scheme } = useTheme();
  const { t: tr } = useTranslation();
  const [name, setName] = useState('');
  const [tone, setTone] = useState<LabelTone>(suggested);
  const trimmed = name.trim();
  const changed = !initial || trimmed !== initial.name || tone !== labelTone(initial.color);
  const ok = trimmed.length > 0 && trimmed.length <= 64 && changed;
  const preview = labelPalette[tone][scheme];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={() => {
        setName(initial?.name ?? '');
        setTone(initial ? labelTone(initial.color) : suggested);
      }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.scrim, { backgroundColor: t.scrim }]}>
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text variant="header" accessibilityRole="header">
            {initial ? tr('inboxTools.editLabel') : tr('inboxTools.newLabel')}
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus={!initial}
            maxLength={64}
            placeholder={tr('inboxTools.namePlaceholder')}
            placeholderTextColor={t.muted}
            accessibilityLabel={tr('inboxTools.name')}
            returnKeyType="done"
            maxFontSizeMultiplier={1.6}
            style={[styles.input, { borderColor: t.border, color: t.text, backgroundColor: t.bg }]}
          />
          <Text variant="section">{tr('inboxTools.color')}</Text>
          <View accessibilityRole="radiogroup" style={styles.swatches}>
            {labelTones.map((k) => {
              const c = labelPalette[k][scheme];
              const on = k === tone;
              return (
                <Pressable
                  key={k}
                  accessibilityRole="radio"
                  accessibilityLabel={tr(`inboxTools.colors.${k}`)}
                  accessibilityState={{ checked: on }}
                  onPress={() => setTone(k)}
                  style={[styles.swatchHit, on && { borderColor: t.text }]}>
                  <View style={[styles.swatch, { backgroundColor: c.bg }]}>
                    <View style={[styles.swatchCore, { backgroundColor: c.fg }]}>
                      {on && <Check size={14} color={c.bg} strokeWidth={3} />}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row' }}>
            <View style={[styles.pill, { backgroundColor: preview.bg }]}>
              <Text variant="caption" color={preview.fg} numberOfLines={1} style={{ fontFamily: fonts.medium }}>
                {trimmed || tr('inboxTools.namePlaceholder')}
              </Text>
            </View>
          </View>
          <View style={styles.actions}>
            {onDelete && (
              <Pressable
                accessibilityRole="button"
                onPress={onDelete}
                disabled={busy}
                hitSlop={8}
                style={[styles.btn, { marginRight: 'auto' }]}>
                <Text color={t.warn}>{tr('inboxTools.delete')}</Text>
              </Pressable>
            )}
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
                onPress={() => onSubmit({ name: trimmed, color: labelPalette[tone].api, tone })}
                hitSlop={8}
                style={styles.btn}>
                <Text style={{ fontFamily: fonts.semibold }} color={ok ? t.text : t.muted}>
                  {initial ? tr('inboxTools.save') : tr('inboxTools.create')}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// The next color for a new label: the first palette entry no label uses yet.
export function nextTone(colors: string[]): LabelTone {
  const used = new Set(colors.map(labelTone));
  return labelTones.find((k) => k !== 'gray' && !used.has(k)) ?? labelTones[colors.length % (labelTones.length - 1)];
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
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  swatchHit: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  swatchCore: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, maxWidth: 200 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 20 },
  btn: { minHeight: 44, justifyContent: 'center' },
});
