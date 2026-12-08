import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { WebhookEvent } from '@/api/resend';
import { TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { parseApiDate } from '@/features/emails';
import { useWebhookEvents } from '@/features/ops';
import { clock, eventColor } from '@/features/webhook-events';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

type Filter = 'all' | 'failed' | 'attempting';
const FILTERS: Filter[] = ['all', 'failed', 'attempting'];

const matches = (e: WebhookEvent, f: Filter) =>
  f === 'all' || (f === 'failed' ? e.status === 'failed' : e.status === 'attempting' || e.status === 'pending');

// What Resend sent to one webhook endpoint, newest first: each event with its delivery status.
export default function WebhookDeliveries() {
  const { id, endpoint } = useLocalSearchParams<{ id: string; endpoint?: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const events = useWebhookEvents(id);
  const [filter, setFilter] = useState<Filter>('all');

  const loaded = useMemo(() => (events.data?.pages ?? []).flatMap((p) => p.data), [events.data]);
  const rows = useMemo(() => loaded.filter((e) => matches(e, filter)), [loaded, filter]);
  const failed = useMemo(() => loaded.filter((e) => e.status === 'failed').length, [loaded]);

  const loadMore = () => {
    if (events.hasNextPage && !events.isFetchingNextPage) events.fetchNextPage();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <View style={styles.header}>
        <View style={{ gap: 4 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('webhooks.deliveries')}
          </Text>
          {!!endpoint && (
            <Text variant="caption" muted sensitive numberOfLines={1} style={{ fontFamily: fonts.mono }}>
              {endpoint}
            </Text>
          )}
          {events.data && (
            <Text variant="secondary" muted>
              {tr('webhooks.loadedEvents', { count: loaded.length, n: formatNumber(loaded.length) })}
              {failed > 0 && (
                <Text variant="secondary" color={t.warn}>
                  {' · '}
                  {formatNumber(failed)} {tr('webhooks.state.failed').toLowerCase()}
                </Text>
              )}
            </Text>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((f) => {
            const on = f === filter;
            return (
              <Pressable
                key={f}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(f)}
                hitSlop={{ top: 4, bottom: 4 }}
                style={[
                  styles.chip,
                  { backgroundColor: on ? t.selBg : t.surface, borderColor: on ? t.selBg : t.border },
                ]}>
                <Text variant="secondary" color={on ? t.selFg : t.text} numberOfLines={1}>
                  {tr(`webhooks.filter.${f}`)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<PullRefresh onRefresh={() => events.refetch()} />}
        onEndReached={filter === 'all' ? loadMore : undefined}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          events.isPending ? (
            <SkeletonList />
          ) : (
            <View style={styles.empty}>
              <Text muted style={{ textAlign: 'center' }}>
                {events.isError
                  ? tr('webhooks.eventsError')
                  : filter === 'all'
                    ? tr('webhooks.noEvents')
                    : tr('webhooks.noMatch')}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          events.isFetchingNextPage ? (
            <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} />
          ) : filter !== 'all' && events.hasNextPage ? (
            <Pressable accessibilityRole="button" onPress={loadMore} hitSlop={8} style={styles.more}>
              <Text variant="bodyMedium">{tr('webhooks.loadMore')}</Text>
            </Pressable>
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <EventRow item={item} hookId={id} first={index === 0} last={index === rows.length - 1} />
        )}
      />
    </View>
  );
}

function EventRow({
  item,
  hookId,
  first,
  last,
}: {
  item: WebhookEvent;
  hookId: string;
  first: boolean;
  last: boolean;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = eventColor(t, item.status);
  const state = tr(`webhooks.state.${item.status}`);
  return (
    <View
      style={[
        styles.rowWrap,
        { backgroundColor: t.surface, borderColor: t.border },
        first && styles.rowFirst,
        last && styles.rowLast,
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.type}, ${state}, ${clock(parseApiDate(item.created_at))}`}
        onPress={() =>
          router.push({ pathname: '/webhook/event', params: { id: hookId, eventId: item.id, type: item.type } })
        }
        style={({ pressed }) => [
          styles.row,
          !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
          pressed && { opacity: 0.6 },
        ]}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 13 }} numberOfLines={1}>
            {item.type}
          </Text>
          <Text variant="caption" muted style={{ fontFamily: fonts.mono, fontSize: 11 }}>
            {clock(parseApiDate(item.created_at))}
          </Text>
        </View>
        <View style={[styles.pill, { backgroundColor: c.bg }]}>
          <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.medium }}>
            {state}
          </Text>
        </View>
        <ChevronRight size={16} color={t.muted} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  chip: { borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  rowWrap: { marginHorizontal: 16, paddingHorizontal: 12, borderLeftWidth: 1, borderRightWidth: 1 },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  rowLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 8 },
  pill: { borderRadius: radius.chip, paddingHorizontal: 9, paddingVertical: 3 },
  empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 32 },
  more: { alignItems: 'center', paddingTop: 16 },
});
