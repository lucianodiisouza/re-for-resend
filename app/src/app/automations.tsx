import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AutomationSummary } from '@/api/resend';
import { Chips, ListFooter, ListState, Pill, SearchField, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { PullRefresh } from '@/components/pull-refresh';
import { editedLabel } from '@/features/audience';
import { useAutomations, type AutomationFilter } from '@/features/automations';
import { useTheme } from '@/theme/theme';

const FILTERS: AutomationFilter[] = ['all', 'enabled', 'disabled'];

export default function Automations() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<AutomationFilter>('all');
  const list = useAutomations(filter);
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const s = query.trim().toLowerCase();
    return list.items.filter(
      (x) => (filter === 'all' || x.status === filter) && (!s || x.name.toLowerCase().includes(s)),
    );
  }, [list.items, filter, query]);
  const narrowed = !!query.trim();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/events')} style={styles.events}>
            <Text>{tr('events.title')}</Text>
          </Pressable>
          <AddButton label={tr('flowEdit.newTitle')} onPress={() => router.push('/new/automation')} />
        </View>
      </TopBar>
      <View style={styles.header}>
        <Title
          title={tr('automations.title')}
          subtitle={
            list.data
              ? tr(list.hasNextPage ? 'automations.countMore' : 'automations.count', { count: list.items.length })
              : undefined
          }
        />
        <SearchField value={query} onChange={setQuery} placeholder={tr('automations.search')} />
        <Chips
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((f) => ({ value: f, label: tr(`automations.filter.${f}`) }))}
        />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(x) => x.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<PullRefresh onRefresh={() => list.refetch()} />}
        onEndReached={narrowed ? undefined : list.loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <ListState
            pending={list.isPending}
            error={list.isError && tr('automations.loadError')}
            onRetry={() => list.refetch()}
            empty={filter === 'all' && !query ? tr('automations.empty') : tr('automations.noMatch')}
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
        renderItem={({ item, index }) => <Row item={item} first={index === 0} last={index === rows.length - 1} />}
      />
    </View>
  );
}

function Row({ item, first, last }: { item: AutomationSummary; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const on = item.status === 'enabled';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/automation/[id]', params: { id: item.id } })}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        <Text variant="bodyMedium" sensitive numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
          {item.name}
        </Text>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Pill label={tr(`automations.status.${item.status}`)} fg={on ? t.ok : t.neutral} bg={on ? t.okBg : t.fill} />
          <Text variant="caption" muted>
            {editedLabel(tr, item.updated_at)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  events: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
