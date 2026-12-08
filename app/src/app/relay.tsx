import { router } from 'expo-router';
import { BellRing, KeyRound, Lock, Mail, Smartphone, SlidersHorizontal, Users, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Group, Row, TopBar } from '@/components/list';
import { Bone, Pulse } from '@/components/skeleton';
import { Text } from '@/components/text';
import { useAlerts } from '@/features/alerts';
import { RELAY_URL } from '@/lib/config';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const KEEPS: { key: string; icon: LucideIcon }[] = [
  { key: 'push', icon: Smartphone },
  { key: 'team', icon: Users },
  { key: 'prefs', icon: SlidersHorizontal },
  { key: 'secret', icon: KeyRound },
  { key: 'events', icon: BellRing },
];
const NEVER: { key: string; icon: LucideIcon }[] = [
  { key: 'token', icon: Lock },
  { key: 'content', icon: Mail },
];

// Reference: lt-Relay. What the push relay is, what it holds and what it never sees. Turning alerts
// off and erasing relay data live on the Alertas screen, next to the switches they undo.
export default function Relay() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const alerts = useAlerts();
  const host = RELAY_URL.replace(/^https?:\/\//, '');
  const state = alerts.data?.kind;
  const connected = state === 'on';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('relay.title')}
        </Text>

        <View style={[styles.card, styles.status, { backgroundColor: t.surface, borderColor: t.border }]}>
          {alerts.isPending ? (
            <Pulse>
              <Bone w={10} h={10} r={5} />
            </Pulse>
          ) : (
            <View style={[styles.dot, { backgroundColor: connected ? t.ok : state === 'off' ? t.neutral : t.warn }]} />
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text>{tr(`relay.state.${state ?? 'loading'}`)}</Text>
            <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
              {host}
            </Text>
          </View>
        </View>

        <List title={tr('relay.keeps')} items={KEEPS} ns="relay.keep" tone="neutral" />
        <List title={tr('relay.never')} items={NEVER} ns="relay.nope" tone="ok" />

        <Group>
          <Row label={tr('relay.manage')} onPress={() => router.push('/alerts')} last />
        </Group>
      </ScrollView>
    </View>
  );
}

function List({
  title,
  items,
  ns,
  tone,
}: {
  title: string;
  items: { key: string; icon: LucideIcon }[];
  ns: string;
  tone: 'neutral' | 'ok';
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  return (
    <View style={{ gap: 8 }}>
      <Text variant="section">{title}</Text>
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        {items.map((r, n) => (
          <View
            key={r.key}
            style={[
              styles.item,
              n < items.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
            ]}>
            <View style={[styles.icon, { backgroundColor: tone === 'ok' ? t.okBg : t.fill }]}>
              <r.icon size={16} color={tone === 'ok' ? t.ok : t.text} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text>{tr(`${ns}.${r.key}.label`)}</Text>
              <Text variant="caption" muted>
                {tr(`${ns}.${r.key}.desc`)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  card: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  icon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
