import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Copy, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Bone, Pulse } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useEmail } from '@/features/emails';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';
import { track } from '@/lib/analytics';

// The raw Retrieve Email response, for debugging what the API actually stored (reference: lt-EmailJSON).
export default function EmailJson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useEmail(id);
  // The HTML body makes the JSON unreadable; its length is enough here, the rendered view shows it.
  const json = q.data
    ? JSON.stringify({ ...q.data, html: q.data.html ? `<${q.data.html.length} chars>` : null }, null, 2)
    : '';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: Platform.OS === 'ios' ? 0 : insets.top }}>
      <View style={[styles.bar, { borderColor: t.border }]}>
        <Text variant="header" style={{ flex: 1 }}>
          JSON
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('newKey.copy')}
          onPress={() =>
            (track('copied', { what: 'email_json' }), Clipboard.setStringAsync(JSON.stringify(q.data, null, 2))).then(
              () => toast(tr('common.copied')),
            )
          }
          style={styles.icon}>
          <Copy size={20} color={t.text} strokeWidth={2} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('email.close')}
          onPress={() => router.back()}
          style={styles.icon}>
          <X size={22} color={t.text} strokeWidth={2} />
        </Pressable>
      </View>
      {q.data ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}>
          <Text sensitive selectable style={{ fontFamily: fonts.mono, fontSize: 12, lineHeight: 18 }}>
            {json}
          </Text>
        </ScrollView>
      ) : (
        <Pulse style={{ padding: 16 }}>
          {LINES.map(([indent, w], n) => (
            <Bone key={n} w={`${w}%`} h={10} style={{ marginVertical: 4, marginLeft: indent * 14 }} />
          ))}
        </Pulse>
      )}
    </View>
  );
}

// Indent level and width of each placeholder line, read as a pretty-printed object (18px lines, as the JSON).
const LINES: [number, number][] = [
  [0, 4],
  [1, 52],
  [1, 38],
  [1, 60],
  [1, 44],
  [1, 30],
  [2, 48],
  [2, 36],
  [1, 8],
  [1, 56],
  [1, 42],
  [1, 34],
  [0, 4],
];

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 20,
    paddingRight: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
  },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
