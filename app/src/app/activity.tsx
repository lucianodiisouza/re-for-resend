import { router } from 'expo-router';
import {
  Ban,
  Check,
  CheckCheck,
  CircleAlert,
  CircleX,
  Clock,
  Gauge,
  Globe,
  Inbox,
  MailX,
  type LucideIcon,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Title } from '@/components/controls';
import { Group, TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { SkeletonRows } from '@/components/skeleton';
import { Text } from '@/components/text';
import { useActivity, type ActivityItem, type ActivityKind } from '@/features/activity';
import { useOverview } from '@/features/overview';
import i18n from '@/i18n';
import { daysAgo, formatDay, formatNumber, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import type { Palette } from '@/theme/tokens';

// Atividade (lt-Activity / dk-Activity): the last 7 days grouped by day, newest first. Opened from the
// bell on the Overview and under a push's own screen, so back from a push lands here.

const ICON: Record<ActivityKind, LucideIcon> = {
  bounced: CircleAlert,
  complained: Ban,
  failed: CircleX,
  suppressed: MailX,
  received: Inbox,
  domainVerified: Check,
  domainPending: Clock,
  domainFailed: Globe,
  domainPartial: Globe,
  usage: Gauge,
};

function tone(t: Palette, k: ActivityKind) {
  if (k === 'received') return { fg: t.info, bg: t.infoBg };
  if (k === 'domainVerified') return { fg: t.ok, bg: t.okBg };
  if (k === 'domainPending') return { fg: t.neutral, bg: t.fill };
  return { fg: t.warn, bg: t.warnBg };
}

const TITLE: Record<Exclude<ActivityKind, 'usage'>, string> = {
  bounced: 'activity.bounced',
  complained: 'activity.complained',
  failed: 'activity.failedSend',
  suppressed: 'activity.suppressed',
  received: 'activity.received',
  domainVerified: 'activity.domainVerified',
  domainPending: 'activity.domainPending',
  domainFailed: 'activity.domainFailed',
  domainPartial: 'activity.domainPartial',
};

const MARK = '\u0000';

// The title with the address or domain in its own span, so privacy mode blurs only that part.
function titleParts(i: ActivityItem): [string, string, string] {
  if (i.kind === 'usage' && i.usage) {
    const what = i18n.t(`activity.usage.${i.usage.key}`);
    const share = i.usage.used / i.usage.limit;
    const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 }).format(
      Math.floor(share * 100) / 100,
    );
    return [i18n.t(share >= 1 ? 'activity.usageFull' : 'activity.usageNear', { what, pct }), '', ''];
  }
  const key = i.count ? `activity.${i.kind}Group` : TITLE[i.kind as Exclude<ActivityKind, 'usage'>];
  const [a, b = ''] = i18n.t(key, { who: MARK, count: i.count }).split(MARK);
  return [a, i.who, b];
}

function subtitle(i: ActivityItem): string {
  switch (i.kind) {
    case 'usage':
      return i.usage
        ? i18n.t('activity.usageSub', { used: formatNumber(i.usage.used), limit: formatNumber(i.usage.limit) })
        : '';
    case 'domainVerified':
    case 'domainPending':
    case 'domainFailed':
    case 'domainPartial':
      return i18n.t(`activity.${i.kind}Sub`);
    case 'received':
      return `${i.inbox} · ${i.sub || i18n.t('mail.noSubject')}`;
    default:
      return i.sub || i18n.t('mail.noSubject');
  }
}

function dayTitle(ms: number) {
  const n = daysAgo(ms);
  if (n === 0) return i18n.t('activity.today');
  if (n === 1) return i18n.t('activity.yesterday');
  return formatDay(ms);
}

export default function Activity() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const a = useActivity({ deep: true });
  // The week's totals come from Retrieve Metrics, which counts every email, not just the pages read.
  const week = useOverview('7d').data;

  const days: { title: string; items: ActivityItem[] }[] = [];
  for (const i of a.items) {
    const title = dayTitle(i.at);
    const last = days.at(-1);
    if (last?.title === title) last.items.push(i);
    else days.push({ title, items: [i] });
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !a.unread }}
          disabled={!a.unread}
          onPress={a.markAllRead}
          style={({ pressed }) => [styles.markAll, pressed && { opacity: 0.6 }]}>
          <CheckCheck size={18} color={a.unread ? t.text : t.muted} strokeWidth={2} />
          <Text variant="bodyMedium" color={a.unread ? t.text : t.muted}>
            {tr('activity.markAll')}
          </Text>
        </Pressable>
      </TopBar>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={a.refetch} />}>
        <Title
          title={tr('activity.title')}
          subtitle={
            a.pending ? ' ' : a.unread ? tr('activity.summary', { count: a.unread }) : tr('activity.allRead')
          }
        />

        {!!week && (
          <View style={[styles.totals, { backgroundColor: t.surface, borderColor: t.border }]}>
            {(
              [
                ['bounced', week.bounced],
                ['complained', week.complained],
                ['failed', week.failed],
              ] as const
            ).map(([k, n]) => (
              <View key={k} style={styles.total} accessible accessibilityLabel={`${tr(`activity.total.${k}`)}: ${n}`}>
                <Text style={[styles.totalNum, { color: n ? t.warn : t.text }]}>{formatNumber(n)}</Text>
                <Text variant="caption" muted numberOfLines={1}>
                  {tr(`activity.total.${k}`)}
                </Text>
              </View>
            ))}
          </View>
        )}
        {!a.pending && !a.scanned.covered && (
          <Text variant="caption" muted>
            {tr('activity.scanned', { count: a.scanned.emails, n: formatNumber(a.scanned.emails) })}
          </Text>
        )}

        {a.pending ? (
          <Group title={tr('activity.today')}>
            <SkeletonRows rows={4} h={64} dot />
          </Group>
        ) : !days.length ? (
          <Text muted style={styles.empty}>
            {a.failed ? tr('activity.failed') : tr('activity.empty')}
          </Text>
        ) : (
          days.map((d) => (
            <Group key={d.title} title={d.title}>
              {d.items.map((i, n) => (
                <ActivityRow
                  key={i.id}
                  item={i}
                  last={n === d.items.length - 1}
                  onPress={() => {
                    a.markRead([i]);
                    router.push(i.href);
                  }}
                />
              ))}
            </Group>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function ActivityRow({ item, last, onPress }: { item: ActivityItem; last: boolean; onPress: () => void }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const Icon = ICON[item.kind];
  const c = tone(t, item.kind);
  const [pre, who, post] = titleParts(item);
  const sub = subtitle(item);
  const time = formatTime(item.at);
  const weight = item.unread ? fonts.semibold : fonts.regular;
  // Subjects and addresses are user data; domain and limit subtitles are the app's own copy.
  const subSensitive = item.kind === 'received' || !!item.sub;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.unread ? `${tr('activity.unread')}. ` : ''}${pre}${who}${post}, ${time}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
        pressed && { opacity: 0.6 },
      ]}>
      <View style={[styles.icon, { backgroundColor: c.bg }]}>
        <Icon size={16} color={c.fg} strokeWidth={2} />
      </View>
      <View style={styles.text}>
        <Text style={{ fontFamily: weight, lineHeight: 20 }}>
          {pre}
          {!!who && (
            <Text style={{ fontFamily: weight }} sensitive>
              {who}
            </Text>
          )}
          {post}
        </Text>
        <Text variant="secondary" muted numberOfLines={1} sensitive={subSensitive}>
          {sub}
        </Text>
      </View>
      <View style={styles.side}>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {time}
        </Text>
        <View style={[styles.dot, { backgroundColor: item.unread ? t.hi : 'transparent' }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  markAll: { minHeight: 44, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, minHeight: 44 },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 3 },
  side: { alignItems: 'flex-end', gap: 8, paddingTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  empty: { textAlign: 'center', paddingVertical: 32, paddingHorizontal: 12 },
  totals: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.metric, paddingVertical: 14 },
  total: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  totalNum: { fontFamily: fonts.mono, fontSize: 20, lineHeight: 26 },
});
