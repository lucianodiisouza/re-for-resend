import { router } from 'expo-router';
import { Eye, KeyRound, LogOut, PenLine, Server, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth';
import { Pill } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const POINTS: { key: string; icon: LucideIcon }[] = [
  { key: 'reads', icon: Eye },
  { key: 'writes', icon: PenLine },
  { key: 'token', icon: KeyRound },
  { key: 'relay', icon: Server },
  { key: 'revoke', icon: LogOut },
];

// "O que o re: acessa?": the OAuth scope in plain words, linked from login, Sobre and Ajustes.
export default function Access() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const { limited } = useAuth();
  const scope = limited ? 'emails:send' : 'full_access';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <View style={{ gap: 10 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('access.title')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text variant="secondary" muted>
              {tr('access.scope')}
            </Text>
            <Pill label={scope} fg={limited ? t.warn : t.ok} bg={limited ? t.warnBg : t.okBg} />
          </View>
          <Text muted style={{ lineHeight: 22 }}>
            {tr(limited ? 'access.limitedIntro' : 'access.intro')}
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          {POINTS.map((p, n) => (
            <View
              key={p.key}
              style={[
                styles.point,
                n < POINTS.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
              ]}>
              <View style={[styles.icon, { backgroundColor: t.fill }]}>
                <p.icon size={16} color={t.text} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontFamily: fonts.medium }}>{tr(`access.${p.key}.title`)}</Text>
                <Text variant="secondary" muted style={{ lineHeight: 19 }}>
                  {tr(`access.${p.key}.body`)}
                </Text>
              </View>
            </View>
          ))}
        </View>

        <Group>
          <Row label={tr('access.relayLink')} onPress={() => router.push('/relay')} last />
        </Group>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  card: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14 },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
  icon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
