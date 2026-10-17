import { StyleSheet, View } from 'react-native';

import type { Label } from '@/api/inboxes';
import { Text } from '@/components/text';
import { toneIndex } from '@/features/inbox';
import { useTheme } from '@/theme/theme';
import { avatarTones, fonts } from '@/theme/tokens';

export function Avatar({
  name,
  seed,
  size = 40,
  unread,
}: {
  name: string;
  seed: string;
  size?: number;
  unread?: boolean;
}) {
  const { t, scheme } = useTheme();
  const tones = avatarTones[scheme];
  const initial = (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: tones[toneIndex(seed, tones.length)] },
      ]}>
      <Text sensitive style={{ fontFamily: fonts.semibold, fontSize: size * 0.38 }}>
        {initial}
      </Text>
      {unread && <View style={[styles.dot, { backgroundColor: t.hi, borderColor: t.surface }]} />}
    </View>
  );
}

// Labels are the user's own, with their own color from Resend: tinted background, colored text.
export function LabelPill({ label }: { label: Label }) {
  return (
    <View style={[styles.label, { backgroundColor: `${label.color}26` }]}>
      <Text variant="caption" color={label.color} style={{ fontFamily: fonts.medium, fontSize: 11 }} numberOfLines={1}>
        {label.name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: -1, right: -1, width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  label: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, flexShrink: 0, maxWidth: 120 },
});
