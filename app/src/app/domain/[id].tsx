import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RecordCard, StatusPill } from '@/components/dns';
import { ClaimSection, DomainSettings, ForgeSection } from '@/components/domain-sections';
import { ErrorScreen } from '@/components/error-screen';
import { SkeletonDetail } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { useDeleteDomain, useUpdateDomain } from '@/features/actions';
import { claimDone, forgeRecord, useDomain, useDomainClaim, useVerifyDomain } from '@/features/domains';
import { guard } from '@/lib/biometric';
import { parseApiDate } from '@/features/emails';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

export default function DomainScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useDomain(id);
  const verify = useVerifyDomain();
  const d = q.data;
  const update = useUpdateDomain();
  const del = useDeleteDomain();
  const qc = useQueryClient();
  // A domain that isn't verified may be the placeholder of a claim (a domain verified on another team).
  const claimQ = useDomainClaim(id, !!d && d.status !== 'verified');
  const claim = claimQ.data;
  const claiming = !!claim && !claimDone(claim.status);
  const claimed = !!claim && claimDone(claim.status) && d?.status !== 'verified';
  // The Forge record has its own section below (with its status and verify button), so the DNS list
  // leaves it out instead of showing it twice.
  const forge = d ? forgeRecord(d) : undefined;
  const dns = d ? d.records.filter((r) => r !== forge) : [];

  // Once the transfer completes the domain comes back with new DKIM records.
  useEffect(() => {
    if (claim?.status === 'completed') qc.invalidateQueries({ queryKey: ['domain', id] });
  }, [claim?.status, id, qc]);

  // Removing a domain stops every send from it at once, so it confirms and goes through Face ID.
  const confirmDelete = () =>
    d &&
    Alert.alert(
      claiming ? tr('domainMore.claim.cancelTitle', { name: d.name }) : tr('domains.deleteTitle', { name: d.name }),
      claiming ? tr('domainMore.claim.cancelBody') : tr('domains.deleteBody'),
      [
        { text: claiming ? tr('domainMore.claim.keep') : tr('form.cancel'), style: 'cancel' },
        {
          text: claiming ? tr('domainMore.claim.cancel') : tr('domains.delete'),
          style: 'destructive',
          onPress: async () =>
            (await guard(tr('lock.confirm'))) &&
            del.mutate(d.id, {
              onSuccess: () => router.back(),
              onError: (e) => Alert.alert(tr('domains.updateError'), e.message),
            }),
        },
      ],
    );

  const note = claiming
    ? null
    : d?.status === 'failed' || d?.status === 'partially_failed'
      ? tr('domains.failedNote')
      : d?.status === 'temporary_failure'
        ? tr('domains.tempNote')
        : d?.status === 'pending' || d?.status === 'partially_verified'
          ? tr('domains.verifying')
          : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('domains.back')}
          onPress={() => router.back()}
          style={styles.iconButton}>
          <ChevronLeft size={24} color={t.text} strokeWidth={2} />
        </Pressable>
      </View>
      {!d ? (
        q.isError ? (
          <ErrorScreen
            title={tr('domains.loadError')}
            error={q.error}
            failedAt={q.errorUpdatedAt}
            onRetry={() => q.refetch()}
          />
        ) : (
          <SkeletonDetail />
        )
      ) : (
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
          refreshControl={<PullRefresh onRefresh={() => Promise.all([q.refetch(), claimQ.refetch()])} />}>
          <View style={{ gap: 6 }}>
            <View style={styles.titleRow}>
              <Text
                variant="detailTitle"
                accessibilityRole="header"
                numberOfLines={1}
                sensitive
                style={{ flexShrink: 1 }}>
                {d.name}
              </Text>
              <StatusPill status={d.status} />
            </View>
            <Text variant="secondary" muted>
              {d.region} · {tr('domains.addedAt', { date: formatDateTime(parseApiDate(d.created_at)) })}
            </Text>
          </View>

          {!!note && (
            <View style={[styles.banner, { backgroundColor: d.status === 'pending' ? t.infoBg : t.warnBg }]}>
              <Text variant="secondary" style={{ fontSize: 14, lineHeight: 20 }}>
                {note}
              </Text>
            </View>
          )}

          {claiming && <ClaimSection c={claim} domain={d} />}

          {claimed && (
            <View style={[styles.banner, { backgroundColor: t.okBg }]}>
              <Text variant="secondary" style={{ lineHeight: 19 }}>
                {tr('domainMore.claim.done')}
              </Text>
            </View>
          )}

          {!claiming && (
            <>
              <View style={{ gap: 10 }}>
                <Text variant="section">{tr('domains.records')}</Text>
                <Card style={{ paddingHorizontal: 14 }}>
                  {dns.map((r, i) => (
                    <RecordCard key={`${r.record}-${r.type}-${r.name}`} r={r} last={i === dns.length - 1} />
                  ))}
                </Card>
              </View>

              {d.status !== 'verified' && (
                <>
                  <View style={[styles.banner, { backgroundColor: t.infoBg }]}>
                    <Text variant="secondary" sensitive style={{ lineHeight: 19 }}>
                      {tr('domains.suffixNote', { domain: d.name })}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row' }}>
                    <Button
                      label={
                        verify.isPending
                          ? '…'
                          : d.status === 'not_started'
                            ? tr('domains.verify')
                            : tr('domains.verifyAgain')
                      }
                      onPress={() => verify.mutate(d.id, { onError: () => Alert.alert(tr('domains.verifyError')) })}
                    />
                  </View>
                </>
              )}

              <View style={{ gap: 10 }}>
                <Text variant="section">{tr('domains.trackingTitle')}</Text>
                <Card style={{ paddingHorizontal: 14 }}>
                  {(['open_tracking', 'click_tracking'] as const).map((k, i) => (
                    <View
                      key={k}
                      style={[
                        styles.toggle,
                        i === 0 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                      ]}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text>{tr(`domains.${k}`)}</Text>
                        <Text variant="caption" muted>
                          {tr(`domains.${k}Hint`)}
                        </Text>
                      </View>
                      <Switch
                        accessibilityLabel={tr(`domains.${k}`)}
                        value={!!d[k]}
                        onValueChange={(v) =>
                          update.mutate(
                            { id: d.id, [k]: v },
                            { onError: (e) => Alert.alert(tr('domains.updateError'), e.message) },
                          )
                        }
                        trackColor={{ true: t.priBg, false: t.fill }}
                        thumbColor={d[k] ? t.priFg : t.surface}
                        ios_backgroundColor={t.fill}
                      />
                    </View>
                  ))}
                </Card>
                {!d.tracking_subdomain && (
                  <Text variant="caption" muted>
                    {tr('domainMore.subdomainNeeded')}
                  </Text>
                )}
              </View>

              <DomainSettings d={d} />

              <ForgeSection d={d} />
            </>
          )}

          <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.danger}>
            <Text color={t.warn}>{claiming ? tr('domainMore.claim.cancel') : tr('domains.delete')}</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  danger: { minHeight: 44, justifyContent: 'center' },
  topBar: { paddingHorizontal: 8, flexDirection: 'row' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 18 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  banner: { borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 12 },
});
