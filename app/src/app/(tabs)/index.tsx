import { router } from 'expo-router';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock,
  Eye,
  EyeOff,
  Gauge,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react-native';
import { useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { usageStore } from '@/api/client';
import type { EmailSummary, Usage } from '@/api/resend';
import { ErrorScreen } from '@/components/error-screen';
import { Meter } from '@/components/meter';
import { Bone, Pulse } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button, Card, Screen, Segmented } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { parseApiDate, statusColors, useEmails } from '@/features/emails';
import { useTeam } from '@/features/team';
import { useActivity } from '@/features/activity';
import { useUsage } from '@/features/usage';
import {
  useAttention,
  useDomainBreakdown,
  useDomains,
  useOverview,
  type Bucket,
  type Period,
} from '@/features/overview';
import i18n from '@/i18n';
import { daysAgo, formatAgo, formatDay, formatNumber, formatPercent, formatTime } from '@/lib/format';
import { setPrivacy, usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// A rate above zero that rounds to 0,0% reads "<0,1%", so a highlighted cell never shows zero.
const pct = (v: number | null) =>
  v == null ? '—' : v > 0 && v < 0.0005 ? `<${formatPercent(0.001)}` : formatPercent(v);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

// A bar's label: the hour for 24h, the day otherwise. Periods come bucketed in the device timezone, so
// the hour is read straight from the string instead of being converted again.
function bucketLabel(period: string, hourly: boolean) {
  const hm = period.match(/[T ](\d{2}):(\d{2})/);
  if (hourly && hm) return `${hm[1]}:${hm[2]}`;
  const d = period.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!d) return period;
  const ms = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3])).getTime();
  if (daysAgo(ms) === 0) return i18n.t('emails.today');
  if (daysAgo(ms) === 1) return i18n.t('emails.yesterday');
  return new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }).format(ms);
}

export default function Overview() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [period, setPeriod] = useState<Period>('7d');
  const [selected, setSelected] = useState<number | null>(null);
  const team = useTeam();
  const activity = useActivity();
  const privacy = usePrivacy();
  const overview = useOverview(period);
  const attention = useAttention();
  const domains = useDomainBreakdown(period);
  // Cached list of the team's domains: the breakdown only shows with two or more.
  const domainCount = useDomains().data?.length;
  const usage = useUsage();
  // Plan limits close to the cap (contacts, domains, segments, the month's emails) also need attention.
  const plan = usage.data;
  const limits = plan
    ? (
        [
          ['monthly', plan.emails.monthly],
          ['contacts', plan.contacts],
          ['domains', plan.domains],
          ['segments', plan.segments],
        ] as const
      )
        .filter(([, q]) => q.limit != null && q.limit > 0 && q.used / q.limit >= 0.8)
        .map(([key, q]) => ({ key, used: q.used, limit: q.limit! }))
    : [];
  const emails = useEmails();
  const m = overview.data;

  const hourly = m?.granularity === 'hourly';
  const bucket: Bucket | null = m && selected != null ? (m.buckets[selected] ?? null) : null;
  const headline = bucket
    ? {
        label: bucketLabel(bucket.period, hourly),
        sent: bucket.sent,
        delivery: ratio(bucket.delivered, bucket.sent),
        opens: m?.openRate == null ? null : ratio(bucket.opened, bucket.delivered),
        bounce: ratio(bucket.bounced, bucket.sent),
      }
    : {
        label: tr('home.sent'),
        sent: m?.sent ?? null,
        delivery: m?.deliveryRate ?? null,
        opens: m?.openRate ?? null,
        bounce: m?.bounceRate ?? null,
      };

  return (
    <Screen
      refreshControl={
        <PullRefresh
          onRefresh={() =>
            Promise.all([overview.refetch(), attention.refetch(), domains.refetch(), usage.refetch(), emails.refetch()])
          }
        />
      }>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('home.switchTeam')}
          onPress={() => router.push('/teams')}
          style={styles.team}>
          <View style={[styles.teamBadge, { backgroundColor: t.priBg }]}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 14 }} color={t.priFg} sensitive>
              {team.initial}
            </Text>
          </View>
          <View style={{ flexShrink: 1 }}>
            <Text variant="header" numberOfLines={1} sensitive>
              {team.name}
            </Text>
          </View>
          <ChevronDown size={16} color={t.muted} strokeWidth={2} />
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={tr('privacy.toggle')}
            accessibilityState={{ checked: privacy }}
            onPress={() => setPrivacy(!privacy)}
            style={[
              styles.iconButton,
              { backgroundColor: privacy ? t.priBg : t.surface, borderColor: privacy ? t.priBg : t.border },
            ]}>
            {privacy ? (
              <EyeOff size={20} color={t.priFg} strokeWidth={1.8} />
            ) : (
              <Eye size={20} color={t.text} strokeWidth={1.8} />
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              activity.unread > 0
                ? tr('home.notificationsUnread', { count: activity.unread })
                : tr('home.notifications')
            }
            onPress={() => router.push('/activity')}
            style={[styles.iconButton, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Bell size={20} color={t.text} strokeWidth={1.8} />
            {activity.unread > 0 && <View style={[styles.dot, { backgroundColor: t.warn }]} />}
          </Pressable>
        </View>
      </View>

      <View style={[styles.row, { alignItems: 'flex-end' }]}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('home.title')}
        </Text>
        <Segmented
          value={period}
          // A new period draws new bars; the old selection would point at another day.
          onChange={(p) => {
            setPeriod(p);
            setSelected(null);
          }}
          options={[
            { value: '24h', label: '24h' },
            { value: '7d', label: '7d' },
            { value: '30d', label: '30d' },
          ]}
        />
      </View>

      {overview.isError && !m ? (
        <ErrorScreen
          inline
          title={tr('home.loadError')}
          error={overview.error}
          failedAt={overview.errorUpdatedAt}
          onRetry={() => overview.refetch()}
        />
      ) : (
        <Card metric style={{ padding: 18, gap: 14 }}>
          <View style={[styles.row, { alignItems: 'flex-end' }]}>
            <View style={{ flexShrink: 1 }}>
              <Text variant="secondary" muted numberOfLines={1}>
                {headline.label}
              </Text>
              {headline.sent != null ? <Text variant="metric">{formatNumber(headline.sent)}</Text> : <MetricSkeleton />}
            </View>
            {bucket ? (
              <Pressable accessibilityRole="button" onPress={() => setSelected(null)} hitSlop={14}>
                <Text variant="secondary" muted style={{ fontFamily: fonts.medium }}>
                  {tr('home.showTotal')}
                </Text>
              </Pressable>
            ) : (
              m?.sentDelta != null && (
                <Text variant="data" color={m.sentDelta >= 0 ? t.ok : t.warn}>
                  {formatPercent(m.sentDelta, { signed: true })}
                </Text>
              )
            )}
          </View>
          {!m ? (
            <ChartSkeleton bars={period === '24h' ? 24 : period === '7d' ? 7 : 30} />
          ) : m.sent === 0 ? (
            <View style={styles.chartEmpty}>
              <Text variant="secondary" muted>
                {tr('home.noData')}
              </Text>
            </View>
          ) : (
            <Chart buckets={m.buckets} hourly={hourly} selected={selected} onSelect={setSelected} />
          )}
          <View style={[styles.stats, { borderTopColor: t.divider }]}>
            <Stat label={tr('home.delivered')} value={pct(headline.delivery)} />
            <Stat label={tr('home.opens')} value={pct(headline.opens)} />
            <Stat label={tr('home.bounce')} value={pct(headline.bounce)} color={headline.bounce ? t.warn : undefined} />
          </View>
        </Card>
      )}

      {!m && !overview.isError && (
        // Same grid with the labels already in place; only the values wait.
        <View style={{ gap: 10 }}>
          <Text variant="section">{tr('home.details')}</Text>
          <Pulse style={[styles.grid, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Cell label={tr('home.clicks')} value={null} />
            <Cell label={tr('home.spam')} value={null} />
            <Cell label={tr('home.failed')} value={null} last />
            <Cell label={tr('home.hardBounce')} value={null} bottom />
            <Cell label={tr('home.softBounce')} value={null} bottom />
            <Cell label={tr('home.suppressed')} value={null} bottom last />
          </Pulse>
        </View>
      )}
      {m && m.sent > 0 && (
        <View style={{ gap: 10 }}>
          <Text variant="section">{tr('home.details')}</Text>
          <View style={[styles.grid, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Cell label={tr('home.clicks')} value={pct(m.clickRate)} />
            <Cell label={tr('home.spam')} value={pct(m.complaintRate)} warn={m.complained > 0} />
            <Cell label={tr('home.failed')} value={formatNumber(m.failed)} warn={m.failed > 0} last />
            <Cell label={tr('home.hardBounce')} value={formatNumber(m.hardBounced)} warn={m.hardBounced > 0} bottom />
            <Cell label={tr('home.softBounce')} value={formatNumber(m.softBounced)} bottom />
            <Cell label={tr('home.suppressed')} value={formatNumber(m.suppressed)} bottom last />
          </View>
        </View>
      )}

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('home.attention')}</Text>
        {!attention.data && (
          <Pulse style={[styles.attention, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Bone w={36} h={36} r={10} />
            <View style={{ flex: 1 }}>
              <View style={{ height: 20, justifyContent: 'center' }}>
                <Bone w="55%" />
              </View>
              <View style={{ height: 17, justifyContent: 'center' }}>
                <Bone w="38%" h={10} />
              </View>
            </View>
          </Pulse>
        )}
        {attention.data?.length === 0 && limits.length === 0 && (
          <Attention icon={CircleCheck} tone="ok" title={tr('home.allClear')} subtitle={tr(domainCount === 0 ? 'home.allClearNoDomains' : 'home.allClearSub')} />
        )}
        {limits.map((l) => (
          <Attention
            key={l.key}
            icon={Gauge}
            tone="warn"
            title={tr('home.limitTitle', { name: tr(l.key === 'monthly' ? 'usage.emails' : `usage.${l.key}`) })}
            subtitle={tr('home.limitSub', {
              used: formatNumber(l.used),
              limit: formatNumber(l.limit),
              share: formatPercent(l.used / l.limit),
            })}
            onPress={() => router.push('/usage')}
          />
        ))}
        {attention.data?.map((item) =>
          item.kind === 'bounces' ? (
            <Attention
              key="bounces"
              icon={TriangleAlert}
              tone="warn"
              title={tr('home.bouncesLastHour', { count: item.count })}
              subtitle={tr('home.lastHour')}
              onPress={() => router.push('/emails?filter=problems')}
            />
          ) : (
            <Attention
              key={item.id}
              icon={item.status === 'failed' || item.status === 'partially_failed' ? TriangleAlert : Clock}
              tone={item.status === 'failed' || item.status === 'partially_failed' ? 'warn' : 'info'}
              title={item.name}
              sensitiveTitle
              subtitle={tr(`home.domainStatus.${item.status}`, { defaultValue: item.status })}
              onPress={() => router.push({ pathname: '/domain/[id]', params: { id: item.id } })}
            />
          ),
        )}
      </View>

      <Quota usage={usage.data} pending={usage.isPending} />

      {domains.isPending && (domainCount ?? 2) > 1 && (
        <ListSkeleton rows={Math.min(3, domainCount ?? 2)} kind="meter" track />
      )}
      {(domains.data?.length ?? 0) > 1 && (
        <View style={{ gap: 10 }}>
          <Text variant="section">{tr('home.byDomain')}</Text>
          <View style={[styles.list, { backgroundColor: t.surface, borderColor: t.border }]}>
            {domains.data!.slice(0, 5).map((d, n, all) => {
              const share = m && m.sent > 0 ? Math.min(1, d.sent / m.sent) : d.sent / all[0].sent;
              return (
                <View
                  key={d.id}
                  style={[
                    styles.domainRow,
                    n < all.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                  ]}>
                  <View style={styles.between}>
                    <Text variant="bodyMedium" numberOfLines={1} style={{ flex: 1 }} sensitive>
                      {d.name}
                    </Text>
                    <Text variant="data">{formatNumber(d.sent)}</Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: t.fill }]}>
                    <View style={[styles.trackFill, { width: `${share * 100}%`, backgroundColor: t.text }]} />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {emails.isPending ? (
        <ListSkeleton rows={5} kind="email" link />
      ) : (
        <Recent emails={emails.data?.pages[0]?.data ?? null} />
      )}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label={tr('home.sendTest')} onPress={() => router.push('/new/email')} />
        <Button label={tr('home.newBroadcast')} kind="secondary" onPress={() => router.push('/new/broadcast')} />
      </View>
    </Screen>
  );
}

// Bars you can tap or drag across: the card's headline and stats follow the bar under the finger.
// A tap on the selected bar goes back to the period total.
function Chart({
  buckets,
  hourly,
  selected,
  onSelect,
}: {
  buckets: Bucket[];
  hourly: boolean;
  selected: number | null;
  onSelect: (i: number | null) => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [width, setWidth] = useState(0);
  const scrub = useRef({ x: 0, y: 0, active: false });
  const max = Math.max(1, ...buckets.map((b) => b.sent));
  const last = buckets.length - 1;
  const at = (x: number) => Math.min(last, Math.max(0, Math.floor((x / Math.max(1, width)) * buckets.length)));
  const current = selected ?? last;

  return (
    <View style={{ gap: 6 }}>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        // A tap picks a bar, a sideways drag scrubs through them, and a vertical drag is left to the
        // screen's scroll (it can take the touch back until the drag turns sideways).
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => !scrub.current.active}
        onResponderGrant={(e) => {
          scrub.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, active: false };
        }}
        onResponderMove={(e) => {
          const g = scrub.current;
          const dx = Math.abs(e.nativeEvent.pageX - g.x);
          const dy = Math.abs(e.nativeEvent.pageY - g.y);
          if (!g.active && dx > 8 && dx > dy) g.active = true;
          if (g.active) onSelect(at(e.nativeEvent.locationX));
        }}
        onResponderRelease={(e) => {
          if (scrub.current.active) return;
          const i = at(e.nativeEvent.locationX);
          onSelect(i === selected ? null : i);
        }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={tr('home.chartLabel')}
        accessibilityValue={{
          text: `${bucketLabel(buckets[current].period, hourly)}: ${formatNumber(buckets[current].sent)}`,
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          onSelect(Math.min(last, Math.max(0, current + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))
        }
        style={styles.chart}>
        {/* Children ignore touches so locationX is always relative to the whole chart. */}
        <View pointerEvents="none" style={[styles.bars, { gap: buckets.length > 14 ? 3 : 6 }]}>
          {buckets.map((b, i) => (
            <View
              key={b.period}
              style={{
                flex: 1,
                height: `${Math.max(4, (b.sent / max) * 100)}%`,
                borderRadius: buckets.length > 14 ? 2 : 3,
                backgroundColor: i === current ? t.hi : t.fill,
              }}
            />
          ))}
        </View>
      </View>
      <View style={styles.between} accessible={false} importantForAccessibility="no-hide-descendants">
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {bucketLabel(buckets[0].period, hourly)}
        </Text>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {hourly ? tr('time.now') : bucketLabel(buckets[last].period, hourly)}
        </Text>
      </View>
    </View>
  );
}

// Sending quota from GET /usage: the plan's real limits and reset times (the month follows the billing
// cycle, not the calendar). Without it (an outage, an older grant) the x-resend-*-quota headers still
// say what was used, without a limit.
function Quota({ usage, pending }: { usage: Usage | undefined; pending: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const u = useSyncExternalStore(usageStore.subscribe, usageStore.get);
  const month = usage?.emails.monthly;
  const day = usage?.emails.daily;
  const used = month?.used ?? u.monthlyQuota;
  if (used == null) return pending ? <ListSkeleton rows={1} kind="meter" track caption link /> : null;
  const daily = day && day.limit != null ? day : null;

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.between}>
        <Text variant="section">{tr('home.quota.title')}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push('/usage')} hitSlop={14}>
          <Text variant="caption" muted style={{ fontFamily: fonts.medium }}>
            {tr('home.seeAll')}
          </Text>
        </Pressable>
      </View>
      <View style={[styles.list, { backgroundColor: t.surface, borderColor: t.border, paddingVertical: 4 }]}>
        <Meter
          label={tr('home.quota.month')}
          used={used}
          limit={month?.limit ?? null}
          note={month ? tr('home.quota.renewsOn', { date: formatDay(parseApiDate(month.resets_at)) }) : undefined}
          last={!daily}
        />
        {daily && (
          <Meter
            label={tr('home.quota.today')}
            used={daily.used}
            limit={daily.limit}
            note={tr('home.quota.renewsAt', { time: formatTime(parseApiDate(daily.resets_at)) })}
            last
          />
        )}
      </View>
    </View>
  );
}

function Recent({ emails }: { emails: EmailSummary[] | null }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  if (!emails?.length) return null;
  const list = emails.slice(0, 5);
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.between}>
        <Text variant="section">{tr('home.recent')}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push('/emails')} hitSlop={14}>
          <Text variant="caption" muted style={{ fontFamily: fonts.medium }}>
            {tr('home.seeAll')}
          </Text>
        </Pressable>
      </View>
      <View style={[styles.list, { backgroundColor: t.surface, borderColor: t.border }]}>
        {list.map((e, n) => {
          const c = statusColors(t, e.last_event);
          const status = tr(`emails.status.${e.last_event}`, { defaultValue: e.last_event });
          return (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              accessibilityLabel={`${e.subject}, ${e.to.join(', ')}, ${status}`}
              onPress={() => router.push({ pathname: '/email/[id]', params: { id: e.id } })}
              style={({ pressed }) => [
                styles.recentRow,
                n < list.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                pressed && { opacity: 0.6 },
              ]}>
              <View style={[styles.statusDot, { backgroundColor: c.fg }]} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={styles.between}>
                  <Text variant="bodyMedium" numberOfLines={1} style={{ flex: 1 }} sensitive>
                    {e.subject || '—'}
                  </Text>
                  <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                    {formatAgo(parseApiDate(e.created_at))}
                  </Text>
                </View>
                <View style={styles.between}>
                  <Text variant="secondary" muted numberOfLines={1} style={{ flex: 1 }} sensitive>
                    {e.to.join(', ')}
                  </Text>
                  <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.medium }}>
                    {status}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Placeholders for the Home blocks, the same height as what replaces them so the page does not jump.

// The big number while the period loads: an invisible digit keeps the metric's line height.
function MetricSkeleton() {
  return (
    <Pulse style={{ justifyContent: 'center' }}>
      <Text variant="metric" style={{ opacity: 0 }}>
        0
      </Text>
      <Bone w={110} h={28} r={8} style={{ position: 'absolute', top: '50%', marginTop: -14 }} />
    </Pulse>
  );
}

const BARS = [42, 64, 36, 78, 52, 90, 46, 70, 30, 58, 84, 40];

// Same box as the chart: bars area, then the axis labels.
function ChartSkeleton({ bars }: { bars: number }) {
  return (
    <Pulse style={{ gap: 6 }}>
      <View style={styles.chart}>
        <View style={[styles.bars, { gap: bars > 14 ? 3 : 6 }]}>
          {Array.from({ length: bars }, (_, i) => (
            <Bone
              key={i}
              w={0}
              h={Math.round(BARS[i % BARS.length] * 0.64)}
              r={bars > 14 ? 2 : 3}
              style={{ flex: 1 }}
            />
          ))}
        </View>
      </View>
      <View style={[styles.between, { height: 16 }]}>
        <Bone w={44} h={10} />
        <Bone w={44} h={10} />
      </View>
    </Pulse>
  );
}

// A section title over a card of rows: meters (By domain, Quota) or emails (Latest emails). `track` is
// the meter's bar, `caption` the note under it (Quota), `link` the text on the right of the title.
function ListSkeleton({
  rows,
  kind,
  track,
  caption,
  link,
}: {
  rows: number;
  kind: 'meter' | 'email';
  track?: boolean;
  caption?: boolean;
  link?: boolean;
}) {
  const { t } = useTheme();
  return (
    <Pulse style={{ gap: 10 }}>
      <View style={[styles.between, { height: 16 }]}>
        <Bone w={96} h={10} />
        {link && <Bone w={48} h={10} />}
      </View>
      <View
        style={[styles.list, { backgroundColor: t.surface, borderColor: t.border }, caption && { paddingVertical: 4 }]}>
        {Array.from({ length: rows }, (_, n) => (
          <View
            key={n}
            style={[
              kind === 'meter' ? styles.meter : styles.recentRow,
              n < rows - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
            ]}>
            {kind === 'meter' ? (
              <>
                <View style={[styles.between, { height: 20 }]}>
                  <Bone w={`${[55, 40, 48][n % 3]}%`} />
                  <Bone w={48} h={10} />
                </View>
                {track && <Bone w="100%" h={6} r={3} />}
                {caption && <Bone w="50%" h={10} style={{ marginVertical: 3 }} />}
              </>
            ) : (
              <>
                <Bone w={8} h={8} r={4} style={{ marginTop: 7 }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={[styles.between, { height: 20 }]}>
                    <Bone w={`${[62, 48, 70, 54, 66][n % 5]}%`} />
                    <Bone w={28} h={10} />
                  </View>
                  <View style={[styles.between, { height: 17 }]}>
                    <Bone w={`${[44, 56, 38, 50, 42][n % 5]}%`} h={10} />
                    <Bone w={52} h={10} />
                  </View>
                </View>
              </>
            )}
          </View>
        ))}
      </View>
    </Pulse>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <Text variant="dataLarge" color={color}>
        {value}
      </Text>
    </View>
  );
}

function Cell({
  label,
  value,
  warn,
  bottom,
  last,
}: {
  label: string;
  value: string | null;
  warn?: boolean;
  bottom?: boolean;
  last?: boolean;
}) {
  const { t } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={value == null ? label : `${label}: ${value}`}
      style={[
        styles.cell,
        !bottom && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
        !last && { borderRightWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
      ]}>
      <Text variant="caption" muted numberOfLines={1}>
        {label}
      </Text>
      {value == null ? (
        // dataLarge is 17pt on a ~22pt line.
        <View style={{ height: 22, justifyContent: 'center' }}>
          <Bone w={40} h={14} />
        </View>
      ) : (
        <Text variant="dataLarge" color={warn ? t.warn : undefined}>
          {value}
        </Text>
      )}
    </View>
  );
}

function Attention({
  icon: Icon,
  tone,
  title,
  subtitle,
  sensitiveTitle,
  onPress,
}: {
  icon: LucideIcon;
  tone: 'warn' | 'info' | 'ok';
  title: string;
  subtitle: string;
  sensitiveTitle?: boolean;
  onPress?: () => void;
}) {
  const { t } = useTheme();
  const fg = tone === 'warn' ? t.warn : tone === 'info' ? t.info : t.ok;
  const bg = tone === 'warn' ? t.warnBg : tone === 'info' ? t.infoBg : t.okBg;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.attention,
        { backgroundColor: t.surface, borderColor: t.border },
        pressed && { opacity: 0.8 },
      ]}>
      <View style={[styles.attentionIcon, { backgroundColor: bg }]}>
        <Icon size={18} color={fg} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyMedium" numberOfLines={1} sensitive={sensitiveTitle}>
          {title}
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {onPress && <ChevronRight size={16} color={t.muted} strokeWidth={2} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  team: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  teamBadge: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.iconButton,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4 },
  // Taller than the bars so the whole area is easy to hit.
  chart: { height: 72, justifyContent: 'flex-end' },
  chartEmpty: { height: 72 + 6 + 16, alignItems: 'center', justifyContent: 'center' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 64 },
  stats: { flexDirection: 'row', gap: 8, borderTopWidth: 1, paddingTop: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  cell: { width: '33.333%', paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  list: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14, overflow: 'hidden' },
  meter: { paddingVertical: 12, gap: 8 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  trackFill: { height: 6, borderRadius: 3 },
  domainRow: { paddingVertical: 12, gap: 8 },
  recentRow: { flexDirection: 'row', gap: 12, paddingVertical: 12, alignItems: 'flex-start' },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  attention: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderRadius: 14 },
  attentionIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
