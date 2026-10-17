import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usageStore } from '@/api/client';
import type { EmailQuota } from '@/api/resend';
import { Title } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { PullRefresh } from '@/components/pull-refresh';
import { Bone } from '@/components/skeleton';
import { Meter } from '@/components/meter';
import { parseApiDate } from '@/features/emails';
import { perSecond, useUsage } from '@/features/usage';
import { daysAgo, formatDateTime, formatDay, formatNumber, formatPercent, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Uso e limites. Plan limits and usage come from GET /usage (features/usage); the live rate-limit window
// comes from the ratelimit-* headers of the app's own responses. The window is per team and shared with
// the user's backend.
export default function Usage() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const u = useSyncExternalStore(usageStore.subscribe, usageStore.get);
  const usage = useUsage();
  const plan = usage.data;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const used = u.limit != null && u.remaining != null ? Math.max(0, u.limit - u.remaining) : null;
  const share = used != null && u.limit ? used / u.limit : null;
  const mine = u.mine.filter((x) => now - x < 60_000).length;
  const ago = u.at ? Math.max(0, Math.round((now - u.at) / 1000)) : null;
  // The daily quota is a rolling 24 h: the time alone when it renews today.
  const when = (ms: number) => (daysAgo(ms) === 0 ? formatTime(ms) : formatDateTime(ms));
  const split = (q: EmailQuota) => tr('usage.split', { sent: formatNumber(q.sent), received: formatNumber(q.received) });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        // The usage request also refreshes the rate-limit headers.
        refreshControl={<PullRefresh onRefresh={() => usage.refetch()} />}>
        <Title
          title={tr('usage.title')}
          subtitle={ago != null ? tr('usage.updated', { count: ago }) : tr('usage.noData')}
        />

        {plan ? (
          <>
            <Group title={tr('usage.emails')}>
              <Meter
                label={tr('usage.monthly')}
                used={plan.emails.monthly.used}
                limit={plan.emails.monthly.limit}
                note={`${split(plan.emails.monthly)} · ${tr('usage.renewsOn', { date: formatDateTime(parseApiDate(plan.emails.monthly.resets_at)) })}`}
                last={plan.emails.daily.limit == null}
              />
              {plan.emails.daily.limit != null && (
                <Meter
                  label={tr('usage.daily')}
                  used={plan.emails.daily.used}
                  limit={plan.emails.daily.limit}
                  note={`${split(plan.emails.daily)} · ${tr('usage.renewsAt', { time: when(parseApiDate(plan.emails.daily.resets_at)) })}`}
                  last
                />
              )}
            </Group>

            <Group title={tr('usage.plan')}>
              <Meter label={tr('usage.contacts')} used={plan.contacts.used} limit={plan.contacts.limit} />
              <Meter label={tr('usage.segments')} used={plan.segments.used} limit={plan.segments.limit} />
              <Meter label={tr('usage.domains')} used={plan.domains.used} limit={plan.domains.limit} />
              <Meter
                label={tr('usage.automations')}
                used={plan.automation_runs.used}
                limit={plan.automation_runs.limit}
                note={tr('usage.renewsOn', { date: formatDay(parseApiDate(plan.automation_runs.resets_at)) })}
              />
              <Meter
                label={tr('usage.ai')}
                used={plan.ai_credits.used}
                limit={plan.ai_credits.limit}
                note={
                  plan.ai_credits.next_increase_at
                    ? tr('usage.aiNext', { when: formatDateTime(parseApiDate(plan.ai_credits.next_increase_at)) })
                    : undefined
                }
              />
              <Meter label={tr('usage.broadcasts')} used={plan.broadcasts.used} limit={plan.broadcasts.limit} last />
            </Group>
          </>
        ) : usage.isPending ? (
          <View style={[styles.list, { backgroundColor: t.surface, borderColor: t.border }]}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ paddingVertical: 14, gap: 10 }}>
                <View style={styles.between}>
                  <Bone w={i === 0 ? 96 : 120} h={14} />
                  <Bone w={80} h={14} />
                </View>
                <Bone w="100%" h={6} r={3} />
              </View>
            ))}
          </View>
        ) : (
          // Without /usage (older grants, an outage) the quota headers still say what was used.
          <Group title={tr('usage.quotas')}>
            <Row
              label={tr('usage.daily')}
              meta={u.dailyQuota != null ? formatNumber(u.dailyQuota) : tr('usage.notSent')}
              mono={u.dailyQuota != null}
            />
            <Row
              label={tr('usage.monthly')}
              meta={u.monthlyQuota != null ? formatNumber(u.monthlyQuota) : tr('usage.notSent')}
              mono={u.monthlyQuota != null}
              last
            />
          </Group>
        )}

        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={styles.between}>
            <Text variant="section">{tr('usage.rateLimit')}</Text>
            {share != null && (
              <Text variant="secondary" color={share >= 0.7 ? t.warn : t.muted} style={{ fontFamily: fonts.mono }}>
                {formatPercent(share)}
              </Text>
            )}
          </View>
          <View style={styles.big}>
            <Text style={styles.metric}>{used != null ? formatNumber(used) : '—'}</Text>
            <Text muted style={{ fontFamily: fonts.mono }}>
              {u.limit != null ? tr('usage.ofWindow', { limit: u.limit }) : ''}
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: t.fill }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.min(100, (share ?? 0) * 100)}%`,
                  backgroundColor: (share ?? 0) >= 0.7 ? t.warn : t.hi,
                },
              ]}
            />
          </View>
          <Text variant="caption" muted>
            {u.reset != null ? tr('usage.reset', { count: u.reset }) : tr('usage.window')}
            {plan ? ` ${tr('usage.planRate', { limit: formatNumber(perSecond(plan.rate_limit)) })}` : ''}
          </Text>
        </View>

        <Group title={tr('usage.fromApp')}>
          <Row label={tr('usage.mineMinute')} meta={formatNumber(mine)} mono />
          <Row label={tr('usage.cap')} meta={tr('usage.capValue')} mono last />
        </Group>

        <Text variant="secondary" muted style={{ lineHeight: 19 }}>
          {tr('usage.note')}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  card: { borderWidth: 1, borderRadius: radius.metric, padding: 18, gap: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  metric: { fontFamily: fonts.monoMedium, fontSize: 34 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  list: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
});
