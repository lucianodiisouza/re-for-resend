import { router, type Href } from 'expo-router';
import {
  Ban,
  Bell,
  ChevronDown,
  Gauge,
  KeyRound,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Megaphone,
  SlidersHorizontal,
  SquareTerminal,
  Users,
  Webhook,
  Workflow,
  type LucideIcon,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Group, Row } from '@/components/list';
import { TrialEndedCard } from '@/components/pro';
import { Text } from '@/components/text';
import { Screen } from '@/components/ui';
import { useTeam } from '@/features/team';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

type Item = { key: string; icon: LucideIcon; href?: Href };

// Screens without `href` are not built yet: the row shows but does not open.
const GROUPS: { key: string; items: Item[] }[] = [
  {
    key: 'sending',
    items: [
      { key: 'broadcasts', icon: Megaphone, href: '/broadcasts' },
      { key: 'templates', icon: LayoutTemplate, href: '/templates' },
      { key: 'automations', icon: Workflow, href: '/automations' },
    ],
  },
  {
    key: 'audience',
    items: [
      { key: 'contacts', icon: Users, href: '/contacts' },
      { key: 'segments', icon: Layers, href: '/segments' },
      { key: 'suppressions', icon: Ban, href: '/suppressions' },
    ],
  },
  {
    key: 'operation',
    items: [
      { key: 'logs', icon: SquareTerminal, href: '/logs' },
      { key: 'apiKeys', icon: KeyRound, href: '/api-keys' },
      { key: 'webhooks', icon: Webhook, href: '/webhooks' },
      { key: 'usage', icon: Gauge, href: '/usage' },
      { key: 'alerts', icon: Bell, href: '/alerts' },
    ],
  },
  {
    key: 'device',
    items: [{ key: 'widgets', icon: LayoutGrid, href: '/widgets' }],
  },
];

export default function More() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const team = useTeam();

  return (
    <Screen>
      <View style={styles.header}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('more.title')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('settings.title')}
            onPress={() => router.push('/settings')}
            style={[styles.square, { backgroundColor: t.surface, borderColor: t.border }]}>
            <SlidersHorizontal size={18} color={t.text} strokeWidth={2} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('home.switchTeam')}
            style={[styles.team, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={[styles.badge, { backgroundColor: t.priBg }]}>
              <Text sensitive style={{ fontFamily: fonts.bold, fontSize: 13 }} color={t.priFg}>
                {team.initial}
              </Text>
            </View>
            <Text variant="secondary" sensitive style={{ fontFamily: fonts.medium, maxWidth: 120 }} numberOfLines={1}>
              {team.name}
            </Text>
            <ChevronDown size={14} color={t.muted} strokeWidth={2} />
          </Pressable>
        </View>
      </View>

      <TrialEndedCard />

      {GROUPS.map((g) => (
        <Group key={g.key} title={tr(`more.group.${g.key}`)}>
          {g.items.map((i, n) => (
            <Row
              key={i.key}
              icon={i.icon}
              label={tr(`more.item.${i.key}`)}
              meta={i.href ? undefined : tr('more.soon')}
              last={n === g.items.length - 1}
              onPress={i.href ? () => router.push(i.href!) : undefined}
            />
          ))}
        </Group>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  square: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  team: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingLeft: 6,
    paddingRight: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  badge: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
