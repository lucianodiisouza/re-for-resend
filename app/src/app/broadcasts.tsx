import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BroadcastSummary } from '@/api/resend';
import { Chips, ListFooter, ListState, Pill, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { PullRefresh } from '@/components/pull-refresh';
import {
  broadcastColors,
  broadcastGroup,
  useBroadcasts,
  useSegmentCounts,
  useSegments,
  type BroadcastFilter,
} from '@/features/audience';
import { parseApiDate } from '@/features/emails';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const FILTERS: BroadcastFilter[] = ['all', 'sending', 'scheduled', 'sent', 'draft'];

export default function Broadcasts() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const list = useBroadcasts();
  const segments = useSegments();
  const counts = useSegmentCounts();
  const [filter, setFilter] = useState<BroadcastFilter>('all');

  const rows = useMemo(
    () => list.items.filter((b) => filter === 'all' || broadcastGroup(b.status) === filter),
    [list.items, filter],
  );
  const narrowed = filter !== 'all';

  const segmentLabel = (id: string | null) => {
    if (!id) return null;
    const name = segments.data?.find((s) => s.id === id)?.name;
    const n = counts.data?.by[id];
    return [name, n != null ? formatNumber(n) : null].filter(Boolean).join(' · ') || null;
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('newBroadcast.title')} onPress={() => router.push('/new/broadcast')} />
      </TopBar>
      <View style={styles.header}>
        <Title title={tr('broadcasts.title')} />
        <Chips
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((f) => ({ value: f, label: tr(`broadcasts.filter.${f}`) }))}
        />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<PullRefresh onRefresh={() => list.refetch()} />}
        onEndReached={narrowed ? undefined : list.loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <ListState
            pending={list.isPending}
            error={list.isError && tr('broadcasts.loadError')}
            onRetry={() => list.refetch()}
            empty={filter === 'all' ? tr('broadcasts.empty') : tr('broadcasts.noMatch')}
          />
        }
        ListFooterComponent={
          <ListFooter
            loading={list.isFetchingNextPage}
            narrowed={narrowed}
            hasMore={list.hasNextPage}
            searched={list.items.length}
            onLoadMore={list.loadMore}
          />
        }
        renderItem={({ item, index }) => (
          <Row
            item={item}
            segment={segmentLabel(item.segment_id)}
            first={index === 0}
            last={index === rows.length - 1}
          />
        )}
      />
    </View>
  );
}

// The moment that matters for each status: when it went out, when it will, or when it was last touched.
function broadcastWhen(b: BroadcastSummary) {
  const at = b.sent_at ?? b.scheduled_at ?? b.created_at;
  return formatDateTime(parseApiDate(at));
}

function Row({
  item,
  segment,
  first,
  last,
}: {
  item: BroadcastSummary;
  segment: string | null;
  first: boolean;
  last: boolean;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = broadcastColors(t, item.status);
  const status = tr(`broadcasts.status.${broadcastGroup(item.status)}`);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.name || tr('broadcasts.untitled'), status, broadcastWhen(item), segment]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push({ pathname: '/broadcast/[id]', params: { id: item.id } })}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        <View style={styles.line}>
          <Pill label={status} fg={c.fg} bg={c.bg} caps />
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {broadcastWhen(item)}
          </Text>
        </View>
        <Text variant="bodyMedium" sensitive numberOfLines={1}>
          {item.name || tr('broadcasts.untitled')}
        </Text>
        {!!segment && (
          <Text variant="secondary" sensitive muted numberOfLines={1}>
            {segment}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  row: { paddingVertical: 14, gap: 6 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
