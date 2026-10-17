import Constants from 'expo-constants';
import { AppWindow, Bell, Globe, Inbox, Languages, Layers, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { TopBar } from '@/components/list';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Version notes, newest first. Each entry's copy lives under whatsNew.v<version> in the locales.
const RELEASES: { version: string; points: { key: string; icon: LucideIcon }[] }[] = [
  {
    version: '1.0.0',
    points: [
      { key: 'inbox', icon: Inbox },
      { key: 'alerts', icon: Bell },
      { key: 'domains', icon: Globe },
      { key: 'account', icon: Layers },
      { key: 'pro', icon: AppWindow },
      { key: 'languages', icon: Languages },
    ],
  },
];

const key = (v: string) => `v${v.replace(/\./g, '_')}`;

// "Novidades da versão", linked from Sobre (reference: lt-About).
export default function WhatsNew() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const current = Constants.expoConfig?.version;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('whatsNew.title')}
        </Text>

        {RELEASES.map((r) => (
          <View key={r.version} style={{ gap: 10 }}>
            <View style={styles.head}>
              <Text variant="dataLarge">{r.version}</Text>
              {r.version === current && (
                <Text variant="caption" muted>
                  {tr('whatsNew.installed')}
                </Text>
              )}
            </View>
            <Text muted style={{ lineHeight: 22 }}>
              {tr(`whatsNew.${key(r.version)}.intro`)}
            </Text>
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              {r.points.map((p, n) => (
                <View
                  key={p.key}
                  style={[
                    styles.point,
                    n < r.points.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                  ]}>
                  <View style={[styles.icon, { backgroundColor: t.fill }]}>
                    <p.icon size={16} color={t.text} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontFamily: fonts.medium }}>{tr(`whatsNew.${key(r.version)}.${p.key}.title`)}</Text>
                    <Text variant="secondary" muted style={{ lineHeight: 19 }}>
                      {tr(`whatsNew.${key(r.version)}.${p.key}.body`)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
  icon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
