import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Copy, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
          <Text selectable style={{ fontFamily: fonts.mono, fontSize: 12, lineHeight: 18 }}>
            {json}
          </Text>
        </ScrollView>
      ) : (
        <ActivityIndicator color={t.muted} style={{ marginTop: 32 }} />
      )}
    </View>
  );
}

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
