import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AutomationSummary } from '@/api/resend';
import { Chips, ListState, Pill, SearchField, Title, cardRow, divider } from '@/components/controls';
import { TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { editedLabel } from '@/features/audience';
import { useAutomations, type AutomationFilter } from '@/features/automations';
import { useTheme } from '@/theme/theme';

const FILTERS: AutomationFilter[] = ['all', 'enabled', 'disabled'];

export default function Automations() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const list = useAutomations();
  const [filter, setFilter] = useState<AutomationFilter>('all');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const s = query.trim().toLowerCase();
    return list.items.filter(
      (x) => (filter === 'all' || x.status === filter) && (!s || x.name.toLowerCase().includes(s)),
    );
  }, [list.items, filter, query]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <View style={styles.header}>
        <Title
          title={tr('automations.title')}
          subtitle={list.data ? tr('automations.count', { count: list.items.length }) : undefined}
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
        refreshControl={
          <RefreshControl
            tintColor={t.muted}
            refreshing={list.isRefetching && !list.isFetchingNextPage}
            onRefresh={() => void list.refetch()}
          />
        }
        onEndReached={list.loadMore}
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
          list.isFetchingNextPage ? <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} /> : undefined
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
        <Text variant="bodyMedium" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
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
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
