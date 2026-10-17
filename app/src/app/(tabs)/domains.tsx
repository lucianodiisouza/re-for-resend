import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import type { Domain, DomainDetail } from '@/api/resend';
import { RecordRow, StatusPill } from '@/components/dns';
import { AddButton } from '@/components/list';
import { Text } from '@/components/text';
import { Button, Card, Screen } from '@/components/ui';
import { useDomains, useUnverifiedDetails, useVerifyDomain } from '@/features/domains';
import { useTheme } from '@/theme/theme';

const open = (id: string) => router.push({ pathname: '/domain/[id]', params: { id } });

export default function Domains() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const domains = useDomains();
  const list = domains.data ?? [];
  const verified = list.filter((d) => d.status === 'verified');
  const others = list.filter((d) => d.status !== 'verified');
  const details = useUnverifiedDetails(others.map((d) => d.id));

  return (
    <Screen
      refreshControl={
        <RefreshControl
          tintColor={t.muted}
          refreshing={domains.isRefetching}
          onRefresh={() => {
            domains.refetch();
            details.forEach((d) => d.refetch());
          }}
        />
      }>
      <View style={styles.titleRow}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('domains.title')}
        </Text>
        <AddButton label={tr('newDomain.title')} onPress={() => router.push('/new/domain')} />
      </View>

      {domains.isPending ? (
        <ActivityIndicator color={t.muted} style={{ marginTop: 24 }} />
      ) : domains.isError ? (
        <View style={styles.empty}>
          <Text muted>{tr('domains.loadError')}</Text>
          <Pressable accessibilityRole="button" onPress={() => domains.refetch()} hitSlop={8}>
            <Text variant="bodyMedium">{tr('domains.retry')}</Text>
          </Pressable>
        </View>
      ) : !list.length ? (
        <Text muted>{tr('domains.empty')}</Text>
      ) : null}

      {others.map((d, i) => (
        <PendingCard key={d.id} domain={d} detail={details[i]?.data} />
      ))}

      {!!verified.length && (
        <Card style={{ paddingHorizontal: 16, overflow: 'hidden' }}>
          <View style={{ marginBottom: -1 }}>
            {verified.map((d) => (
              <Pressable
                key={d.id}
                accessibilityRole="button"
                onPress={() => open(d.id)}
                style={({ pressed }) => [styles.item, { borderColor: t.divider }, pressed && { opacity: 0.6 }]}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text variant="bodyMedium" numberOfLines={1}>
                    {d.name}
                  </Text>
                  <Text variant="caption" muted numberOfLines={1}>
                    {subtitle(d, tr)}
                  </Text>
                </View>
                <StatusPill status={d.status} />
                <ChevronRight size={16} color={t.muted} strokeWidth={2} />
              </Pressable>
            ))}
          </View>
        </Card>
      )}
    </Screen>
  );
}

function subtitle(d: Domain, tr: (k: string) => string) {
  return [d.region, d.open_tracking || d.click_tracking ? tr('domains.tracking') : null].filter(Boolean).join(' · ');
}

// A domain that is not verified yet opens straight to what is missing.
function PendingCard({ domain, detail }: { domain: Domain; detail?: DomainDetail }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const verify = useVerifyDomain();
  return (
    <Card style={{ padding: 16, gap: 14, borderColor: domain.status === 'not_started' ? t.border : t.warn }}>
      <Pressable accessibilityRole="button" onPress={() => open(domain.id)} style={styles.pendingHead}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {domain.name}
          </Text>
          <Text variant="caption" muted>
            {subtitle(domain, tr)}
          </Text>
        </View>
        <StatusPill status={domain.status} />
      </Pressable>
      {detail ? (
        <View>
          {detail.records.map((r) => (
            <RecordRow key={`${r.record}-${r.type}-${r.name}`} r={r} />
          ))}
        </View>
      ) : (
        <ActivityIndicator color={t.muted} />
      )}
      <View style={{ flexDirection: 'row' }}>
        <Button
          label={verify.isPending ? '…' : tr('domains.verify')}
          onPress={() => verify.mutate(domain.id, { onError: () => Alert.alert(tr('domains.verifyError')) })}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: 1 },
  pendingHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 24 },
});
