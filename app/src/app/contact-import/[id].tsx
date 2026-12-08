import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '@/components/controls';
import { ErrorScreen } from '@/components/error-screen';
import { ImportBar } from '@/components/import-progress';
import { Group, Row, TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { SkeletonDetail } from '@/components/skeleton';
import { Text } from '@/components/text';
import { importColors, importProgress, useContactImport } from '@/features/contact-data';
import { parseApiDate } from '@/features/emails';
import { formatDateTime, formatNumber, formatPercent } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

// One contact import: status, how far it got and what happened to each row.
export default function ContactImportDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useContactImport(id);
  const i = q.data;

  if (!i) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        {q.isError ? (
          <ErrorScreen
            title={tr('contactData.loadImportError')}
            error={q.error}
            failedAt={q.errorUpdatedAt}
            onRetry={() => q.refetch()}
          />
        ) : (
          <SkeletonDetail />
        )}
      </View>
    );
  }

  const c = importColors(t, i.status);
  const progress = importProgress(i);
  const running = i.status === 'queued' || i.status === 'in_progress';
  const counts = i.counts;
  const rows = counts
    ? ([
        ['total', counts.total, undefined],
        ['created', counts.created, undefined],
        ['updated', counts.updated, undefined],
        ['skipped', counts.skipped, undefined],
        ['failed', counts.failed, counts.failed ? t.warn : undefined],
      ] as const)
    : [];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => q.refetch()} />}>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row' }}>
            <Pill label={tr(`contactData.status.${i.status}`)} fg={c.fg} bg={c.bg} />
          </View>
          <Text variant="detailTitle" accessibilityRole="header">
            {tr('contactData.importTitle')}
          </Text>
          <Text variant="secondary" muted style={{ fontFamily: fonts.mono }}>
            {[
              formatDateTime(parseApiDate(i.created_at)),
              i.completed_at && tr('contactData.finishedAt', { when: formatDateTime(parseApiDate(i.completed_at)) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text variant="caption" muted selectable style={{ fontFamily: fonts.mono }}>
            {i.id}
          </Text>
        </View>

        {running && (
          <View style={{ gap: 8 }}>
            {progress && <ImportBar ratio={progress.ratio} />}
            <Text variant="secondary" muted>
              {progress
                ? tr('contactData.progress', {
                    done: formatNumber(progress.done),
                    total: formatNumber(progress.total),
                    pct: formatPercent(progress.ratio),
                  })
                : tr('contactData.waiting')}
            </Text>
          </View>
        )}

        {rows.length > 0 && (
          <Group title={tr('contactData.rows')}>
            {rows.map(([k, n, color], idx) => (
              <Row
                key={k}
                label={tr(`contactData.row.${k}`)}
                meta={formatNumber(n)}
                metaColor={color}
                mono
                last={idx === rows.length - 1}
              />
            ))}
          </Group>
        )}

        {(i.status === 'failed' || !!counts?.failed) && (
          <Text variant="secondary" muted style={{ lineHeight: 19 }}>
            {tr(i.status === 'failed' ? 'contactData.failedNote' : 'contactData.rowsFailedNote')}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
});
