import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Grouped list used by Mais and Ajustes: a caps section title over a rounded card of rows.
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const { t } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {!!title && <Text variant="section">{title}</Text>}
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>{children}</View>
    </View>
  );
}

export function Row({
  label,
  icon: Icon,
  meta,
  metaColor,
  mono,
  last,
  onPress,
  onLongPress,
  right,
  sensitive,
}: {
  label: string;
  icon?: LucideIcon;
  meta?: string;
  metaColor?: string;
  mono?: boolean;
  last?: boolean;
  onPress?: () => void;
  // Secondary actions (rename, delete); VoiceOver reaches them through the actions rotor.
  onLongPress?: () => void;
  right?: ReactNode;
  // Blurred in privacy mode: the label, the meta, or both (true).
  sensitive?: boolean | 'label' | 'meta';
}) {
  const { t } = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={meta ? `${label}, ${meta}` : label}
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityActions={onLongPress ? [{ name: 'longpress' }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && onLongPress?.()}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
        pressed && { opacity: 0.6 },
      ]}>
      {Icon && (
        <View style={[styles.icon, { backgroundColor: t.fill }]}>
          <Icon size={16} color={t.text} strokeWidth={2} />
        </View>
      )}
      <Text style={{ flex: 1 }} numberOfLines={1} sensitive={sensitive === true || sensitive === 'label'}>
        {label}
      </Text>
      {!!meta && (
        <Text
          variant={mono ? 'caption' : 'secondary'}
          color={metaColor ?? t.muted}
          numberOfLines={1}
          sensitive={sensitive === true || sensitive === 'meta'}
          // Capped so a long value at large text sizes leaves room for the label.
          style={[{ flexShrink: 1, maxWidth: '60%' }, mono && { fontFamily: fonts.mono }]}>
          {meta}
        </Text>
      )}
      {right}
      {onPress && !right && <ChevronRight size={16} color={t.muted} strokeWidth={2} />}
    </Pressable>
  );
}

// Back button bar for pushed screens.
export function TopBar({ children }: { children?: ReactNode }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('common.back')}
        // Opened by a deep link there is nothing under the screen: back goes to the Overview.
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={styles.back}>
        <ChevronLeft size={24} color={t.text} strokeWidth={2} />
      </Pressable>
      {children}
    </View>
  );
}

// Square "+" that opens a creation sheet; primary colors so it reads as the screen's main action.
export function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { t } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.add, { backgroundColor: t.priBg }, pressed && { opacity: 0.8 }]}>
      <Plus size={20} color={t.priFg} strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  add: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8 },
  icon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
