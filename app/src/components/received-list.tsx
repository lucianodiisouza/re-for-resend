import { router } from 'expo-router';
import { Paperclip } from 'lucide-react-native';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, View } from 'react-native';

import type { ReceivedSummary } from '@/api/resend';
import { PullRefresh } from '@/components/pull-refresh';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { parseApiDate } from '@/features/emails';
import { matchesReceived, splitAddress, useReceived } from '@/features/received';
import { daysAgo, formatDay, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

type Row = ReceivedSummary & { ms: number };

// Emails received on the team's receiving domains (not Inboxes), grouped by day like the sent list.
export function ReceivedList({ query }: { query: string }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const received = useReceived();
  const narrowed = query.trim() !== '';

  const loaded = useMemo<Row[]>(
    () => (received.data?.pages ?? []).flatMap((p) => p.data).map((e) => ({ ...e, ms: parseApiDate(e.created_at) })),
    [received.data],
  );
  const rows = useMemo(() => loaded.filter((e) => matchesReceived(e, query)), [loaded, query]);

  const sections = useMemo(() => {
    const out: { title: string; data: Row[] }[] = [];
    for (const r of rows) {
      const d = daysAgo(r.ms);
      const title = d === 0 ? tr('emails.today') : d === 1 ? tr('emails.yesterday') : formatDay(r.ms);
      const last = out.at(-1);
      if (last?.title === title) last.data.push(r);
      else out.push({ title, data: [r] });
    }
    return out;
  }, [rows, tr]);

  const loadMore = () => {
    if (received.hasNextPage && !received.isFetchingNextPage) received.fetchNextPage();
  };

  const empty = () => {
    if (received.isPending) return <SkeletonList />;
    if (received.isError)
      return (
        <View style={styles.empty}>
          <Text muted>{tr('received.loadError')}</Text>
          <Pressable accessibilityRole="button" onPress={() => received.refetch()} hitSlop={12}>
            <Text variant="bodyMedium">{tr('emails.retry')}</Text>
          </Pressable>
        </View>
      );
    return (
      <View style={styles.empty}>
        <Text muted style={{ textAlign: 'center' }}>
          {narrowed ? tr('emails.noMatch') : tr('received.empty')}
        </Text>
      </View>
    );
  };

  return (
    <SectionList
      sections={sections}
      keyExtractor={(r) => r.id}
      stickySectionHeadersEnabled={false}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
      refreshControl={<PullRefresh onRefresh={() => received.refetch()} />}
      onEndReached={narrowed ? undefined : loadMore}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={empty}
      renderSectionHeader={({ section }) => (
        <Text variant="section" style={styles.sectionTitle}>
          {section.title}
        </Text>
      )}
      renderItem={({ item, index, section }) => (
        <ReceivedRow item={item} first={index === 0} last={index === section.data.length - 1} />
      )}
      ListFooterComponent={
        received.isFetchingNextPage ? (
          <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} />
        ) : narrowed && loaded.length > 0 ? (
          <View style={styles.footer}>
            <Text variant="caption" muted>
              {tr('emails.searchedPages', { count: loaded.length })}
            </Text>
            {received.hasNextPage && (
              <Pressable accessibilityRole="button" onPress={loadMore} hitSlop={12}>
                <Text variant="bodyMedium">{tr('emails.loadMore')}</Text>
              </Pressable>
            )}
          </View>
        ) : undefined
      }
    />
  );
}

function ReceivedRow({ item, first, last }: { item: Row; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const from = splitAddress(item.from);
  const files = item.attachments.filter((a) => a.content_disposition !== 'inline').length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.subject || tr('received.noSubject')}, ${from.name || from.address}, ${formatTime(item.ms)}`}
      onPress={() => router.push({ pathname: '/received/[id]', params: { id: item.id } })}
      style={({ pressed }) => [
        styles.rowWrap,
        { backgroundColor: pressed ? t.fill : t.surface, borderColor: t.border },
        first && styles.rowFirst,
        last && styles.rowLast,
      ]}>
      <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={styles.line}>
            <Text variant="bodyMedium" sensitive numberOfLines={1} style={{ flex: 1 }}>
              {from.name || from.address}
            </Text>
            <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
              {formatTime(item.ms)}
            </Text>
          </View>
          <View style={styles.line}>
            <Text variant="secondary" sensitive numberOfLines={1} style={{ flex: 1 }}>
              {item.subject || tr('received.noSubject')}
            </Text>
            {files > 0 && <Paperclip size={14} color={t.muted} strokeWidth={2} />}
          </View>
          <Text variant="caption" sensitive muted numberOfLines={1} style={{ fontFamily: fonts.mono }}>
            → {item.to.join(', ')}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { paddingHorizontal: 30, paddingTop: 12, paddingBottom: 8 },
  rowWrap: { marginHorizontal: 16, paddingHorizontal: 14, borderLeftWidth: 1, borderRightWidth: 1 },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  rowLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  row: { paddingVertical: 12 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 48, paddingHorizontal: 32 },
  footer: { alignItems: 'center', gap: 10, paddingTop: 16 },
});
