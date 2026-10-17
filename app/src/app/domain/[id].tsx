import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RecordCard, StatusPill } from '@/components/dns';
import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';
import { useDomain, useVerifyDomain } from '@/features/domains';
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

  const note =
    d?.status === 'failed' || d?.status === 'partially_failed'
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
        <View style={styles.center}>
          {q.isError ? <Text muted>{tr('domains.loadError')}</Text> : <ActivityIndicator color={t.muted} />}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
          refreshControl={<RefreshControl tintColor={t.muted} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}>
          <View style={{ gap: 6 }}>
            <View style={styles.titleRow}>
              <Text variant="detailTitle" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>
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

          <View style={{ gap: 10 }}>
            <Text variant="section">{tr('domains.records')}</Text>
            <Card style={{ paddingHorizontal: 14 }}>
              {d.records.map((r, i) => (
                <RecordCard key={`${r.record}-${r.type}-${r.name}`} r={r} last={i === d.records.length - 1} />
              ))}
            </Card>
          </View>

          {d.status !== 'verified' && (
            <>
              <View style={[styles.banner, { backgroundColor: t.infoBg }]}>
                <Text variant="secondary" style={{ lineHeight: 19 }}>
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
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 8, flexDirection: 'row' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 18 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  banner: { borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 12 },
});
