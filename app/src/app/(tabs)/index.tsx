import { router } from 'expo-router';
import { Bell, ChevronDown, ChevronRight, Clock, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { TrialEndingCard, TrialTag } from '@/components/pro';
import { ErrorScreen } from '@/components/error-screen';
import { Text } from '@/components/text';
import { Button, Card, Screen, Segmented } from '@/components/ui';
import { useTeam } from '@/features/team';
import { useAttention, useOverview, type Period } from '@/features/overview';
import { formatNumber, formatPercent } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const pct = (v: number | null) => (v == null ? '—' : formatPercent(v));

export default function Overview() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [period, setPeriod] = useState<Period>('7d');
  const team = useTeam();
  const overview = useOverview(period);
  const attention = useAttention();
  const m = overview.data;
  const max = Math.max(1, ...(m?.bars ?? [0]));
  const refreshing = overview.isRefetching || attention.isRefetching;

  return (
    <Screen
      refreshControl={
        <RefreshControl
          tintColor={t.muted}
          refreshing={refreshing}
          onRefresh={() => {
            overview.refetch();
            attention.refetch();
          }}
        />
      }>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('home.switchTeam')}
          onPress={() => router.push('/teams')}
          style={styles.team}>
          <View style={[styles.teamBadge, { backgroundColor: t.priBg }]}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 14 }} color={t.priFg}>
              {team.initial}
            </Text>
          </View>
          <View style={{ flexShrink: 1 }}>
            <Text variant="header" numberOfLines={1}>
              {team.name}
            </Text>
            <TrialTag />
          </View>
          <ChevronDown size={16} color={t.muted} strokeWidth={2} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('home.notifications')}
          onPress={() => router.push('/alerts')}
          style={[styles.iconButton, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Bell size={20} color={t.text} strokeWidth={1.8} />
          {!!attention.data?.length && <View style={[styles.dot, { backgroundColor: t.warn }]} />}
        </Pressable>
      </View>

      <View style={[styles.row, { alignItems: 'flex-end' }]}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('home.title')}
        </Text>
        <Segmented
          value={period}
          onChange={setPeriod}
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
          <>
            <View style={[styles.row, { alignItems: 'flex-end' }]}>
              <View>
                <Text variant="secondary" muted>
                  {tr('home.sent')}
                </Text>
                <Text variant="metric">{m ? formatNumber(m.sent) : '—'}</Text>
              </View>
              {m?.sentDelta != null && (
                <Text variant="data" color={m.sentDelta >= 0 ? t.ok : t.warn}>
                  {formatPercent(m.sentDelta, { signed: true })}
                </Text>
              )}
            </View>
            <View style={styles.bars} accessible={false} importantForAccessibility="no-hide-descendants">
              {!m ? (
                <ActivityIndicator color={t.muted} style={{ flex: 1, alignSelf: 'center' }} />
              ) : m.sent === 0 ? (
                <Text variant="secondary" muted style={{ alignSelf: 'center' }}>
                  {tr('home.noData')}
                </Text>
              ) : (
                m.bars.map((v, i) => (
                  <View
                    key={i}
                    style={{
                      flex: 1,
                      height: `${Math.max(4, (v / max) * 100)}%`,
                      borderRadius: m.bars.length > 14 ? 2 : 3,
                      backgroundColor: i === m.bars.length - 1 ? t.hi : t.fill,
                    }}
                  />
                ))
              )}
            </View>
            <View style={[styles.stats, { borderTopColor: t.divider }]}>
              <Stat label={tr('home.delivered')} value={pct(m?.deliveryRate ?? null)} />
              <Stat label={tr('home.opens')} value={pct(m?.openRate ?? null)} />
              <Stat
                label={tr('home.bounce')}
                value={pct(m?.bounceRate ?? null)}
                color={m?.bounceRate ? t.warn : undefined}
              />
            </View>
          </>
        </Card>
      )}

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('home.attention')}</Text>
        {attention.data?.length === 0 && <Text muted>{tr('home.allClear')}</Text>}
        {attention.data?.map((item) =>
          item.kind === 'bounces' ? (
            <Attention
              key="bounces"
              icon={TriangleAlert}
              tone="warn"
              title={tr('home.bouncesLastHour', { count: item.count })}
              subtitle={tr('home.lastHour')}
            />
          ) : (
            <Attention
              key={item.name}
              icon={item.status === 'failed' || item.status === 'partially_failed' ? TriangleAlert : Clock}
              tone={item.status === 'failed' || item.status === 'partially_failed' ? 'warn' : 'info'}
              title={item.name}
              subtitle={tr(`home.domainStatus.${item.status}`, { defaultValue: item.status })}
            />
          ),
        )}
      </View>

      <TrialEndingCard />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label={tr('home.sendTest')} onPress={() => router.push('/new/email')} />
        <Button label={tr('home.newBroadcast')} kind="secondary" onPress={() => router.push('/new/broadcast')} />
      </View>
    </Screen>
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

function Attention({
  icon: Icon,
  tone,
  title,
  subtitle,
}: {
  icon: LucideIcon;
  tone: 'warn' | 'info';
  title: string;
  subtitle: string;
}) {
  const { t } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.attention,
        { backgroundColor: t.surface, borderColor: t.border },
        pressed && { opacity: 0.8 },
      ]}>
      <View style={[styles.attentionIcon, { backgroundColor: tone === 'warn' ? t.warnBg : t.infoBg }]}>
        <Icon size={18} color={tone === 'warn' ? t.warn : t.info} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyMedium" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <ChevronRight size={16} color={t.muted} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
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
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 64 },
  stats: { flexDirection: 'row', gap: 8, borderTopWidth: 1, paddingTop: 14 },
  attention: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderRadius: 14 },
  attentionIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
