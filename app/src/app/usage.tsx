import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usageStore } from '@/api/client';
import { Title } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { useDomains } from '@/features/overview';
import { formatNumber, formatPercent } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Everything here comes from the ratelimit-* and x-resend-*-quota headers of the app's own responses:
// the API has no usage endpoint. The window is per team and shared with the user's backend.
export default function Usage() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const u = useSyncExternalStore(usageStore.subscribe, usageStore.get);
  const domains = useDomains();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const used = u.limit != null && u.remaining != null ? Math.max(0, u.limit - u.remaining) : null;
  const share = used != null && u.limit ? used / u.limit : null;
  const mine = u.mine.filter((x) => now - x < 60_000).length;
  const ago = u.at ? Math.max(0, Math.round((now - u.at) / 1000)) : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          // Any request refreshes the headers: the domain list is the cheapest one the app already makes.
          <RefreshControl
            tintColor={t.muted}
            refreshing={domains.isRefetching}
            onRefresh={() => void domains.refetch()}
          />
        }>
        <Title
          title={tr('usage.title')}
          subtitle={ago != null ? tr('usage.updated', { count: ago }) : tr('usage.noData')}
        />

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
          </Text>
        </View>

        <Group title={tr('usage.fromApp')}>
          <Row label={tr('usage.mineMinute')} meta={formatNumber(mine)} mono />
          <Row label={tr('usage.cap')} meta={tr('usage.capValue')} mono last />
        </Group>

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
});
