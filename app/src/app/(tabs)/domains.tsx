import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { Domain, DomainDetail } from '@/api/resend';
import { RecordRow, StatusPill } from '@/components/dns';
import { AddButton } from '@/components/list';
import { ErrorScreen } from '@/components/error-screen';
import { Bone, Pulse, SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button, Card, Screen } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { UNVERIFIED_PRELOAD, useDomains, useUnverifiedDetails, useVerifyDomain } from '@/features/domains';
import { useTheme } from '@/theme/theme';

const open = (id: string) => router.push({ pathname: '/domain/[id]', params: { id } });

export default function Domains() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const domains = useDomains();
  const list = domains.data ?? [];
  const verified = list.filter((d) => d.status === 'verified');
  const others = list.filter((d) => d.status !== 'verified');
  // DNS records load for the first few pending domains on their own and for the rest when asked:
  // one request per domain, so a team with many pending domains doesn't spend its limit on cards it
  // never looks at.
  const [asked, setAsked] = useState<string[]>([]);
  const shown = others.filter((d, i) => i < UNVERIFIED_PRELOAD || asked.includes(d.id)).map((d) => d.id);
  const details = useUnverifiedDetails(shown);
  const detailOf = (id: string) => details[shown.indexOf(id)]?.data;

  return (
    <Screen
      refreshControl={
        <PullRefresh onRefresh={() => Promise.all([domains.refetch(), ...details.map((d) => d.refetch())])} />
      }>
      <View style={styles.titleRow}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('domains.title')}
        </Text>
        <AddButton label={tr('newDomain.title')} onPress={() => router.push('/new/domain')} />
      </View>

      {domains.isPending ? (
        <SkeletonList rows={4} flush />
      ) : domains.isError ? (
        <ErrorScreen
          inline
          title={tr('domains.loadError')}
          error={domains.error}
          failedAt={domains.errorUpdatedAt}
          onRetry={() => domains.refetch()}
        />
      ) : !list.length ? (
        <Text muted>{tr('domains.empty')}</Text>
      ) : null}

      {others.map((d) => (
        <PendingCard
          key={d.id}
          domain={d}
          detail={detailOf(d.id)}
          onShowRecords={shown.includes(d.id) ? undefined : () => setAsked((a) => [...a, d.id])}
        />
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
                  <Text variant="bodyMedium" sensitive numberOfLines={1}>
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
function PendingCard({
  domain,
  detail,
  onShowRecords,
}: {
  domain: Domain;
  detail?: DomainDetail;
  onShowRecords?: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const verify = useVerifyDomain();
  return (
    <Card style={{ padding: 16, gap: 14, borderColor: domain.status === 'not_started' ? t.border : t.warn }}>
      <Pressable accessibilityRole="button" onPress={() => open(domain.id)} style={styles.pendingHead}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyMedium" sensitive numberOfLines={1}>
            {domain.name}
          </Text>
          <Text variant="caption" muted>
            {subtitle(domain, tr)}
          </Text>
        </View>
        <StatusPill status={domain.status} />
      </Pressable>
      {onShowRecords ? (
        <Pressable accessibilityRole="button" onPress={onShowRecords} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text color={t.text}>{tr('domains.showRecords')}</Text>
        </Pressable>
      ) : detail ? (
        <View>
          {detail.records.map((r) => (
            <RecordRow key={`${r.record}-${r.type}-${r.name}`} r={r} />
          ))}
        </View>
      ) : (
        <RecordsSkeleton />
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

// Shaped like RecordRow, for the three records a new domain starts with (MX, SPF, DKIM).
function RecordsSkeleton() {
  const { t } = useTheme();
  return (
    <Pulse>
      {[58, 46, 64].map((w) => (
        <View key={w} style={[styles.record, { borderColor: t.divider }]}>
          <Bone w={28} h={10} style={{ marginRight: 16 }} />
          <View style={{ flex: 1, gap: 6 }}>
            <Bone w={`${w}%`} />
            <Bone w={56} h={10} />
          </View>
          <Bone w={40} h={40} r={10} />
        </View>
      ))}
    </Pulse>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: 1 },
  pendingHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  record: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 24 },
});
