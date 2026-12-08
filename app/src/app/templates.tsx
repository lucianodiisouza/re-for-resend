import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TemplateSummary } from '@/api/resend';
import { Chips, ListFooter, ListState, Pill, SearchField, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { PullRefresh } from '@/components/pull-refresh';
import { editedLabel, useTemplates, type TemplateFilter } from '@/features/audience';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const FILTERS: TemplateFilter[] = ['all', 'published', 'draft'];

export default function Templates() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const list = useTemplates();
  const [filter, setFilter] = useState<TemplateFilter>('all');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const s = query.trim().toLowerCase();
    return list.items.filter(
      (x) =>
        (filter === 'all' || x.status === filter) &&
        (!s || x.name.toLowerCase().includes(s) || (x.alias ?? '').toLowerCase().includes(s)),
    );
  }, [list.items, filter, query]);
  const narrowed = !!query.trim() || filter !== 'all';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('tplEdit.newTitle')} onPress={() => router.push('/new/template')} />
      </TopBar>
      <View style={styles.header}>
        <Title
          title={tr('templates.title')}
          subtitle={
            list.data
              ? tr(list.hasNextPage ? 'templates.countMore' : 'templates.count', { count: list.items.length })
              : undefined
          }
        />
        <SearchField value={query} onChange={setQuery} placeholder={tr('templates.search')} />
        <Chips
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((f) => ({ value: f, label: tr(`templates.filter.${f}`) }))}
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
            error={list.isError && tr('templates.loadError')}
            onRetry={() => list.refetch()}
            empty={filter === 'all' && !query ? tr('templates.empty') : tr('templates.noMatch')}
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

function Row({ item, first, last }: { item: TemplateSummary; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const published = item.status === 'published';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/template/[id]', params: { id: item.id } })}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text variant="bodyMedium" sensitive numberOfLines={1}>
            {item.name}
          </Text>
          {!!item.alias && (
            <Text variant="caption" sensitive muted numberOfLines={1} style={{ fontFamily: fonts.mono }}>
              {item.alias}
            </Text>
          )}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Pill
            label={tr(`templates.status.${published ? 'published' : 'draft'}`)}
            fg={published ? t.ok : t.neutral}
            bg={published ? t.okBg : t.fill}
          />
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
