import { router } from 'expo-router';
import { Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { EventDef } from '@/api/resend';
import { ListFooter, ListState, SearchField, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { Text } from '@/components/text';
import { editedLabel } from '@/features/audience';
import { useEvents } from '@/features/automations';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

// Named events that start automations: the trigger and wait steps refer to them by name.
export default function Events() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const list = useEvents();
  const [query, setQuery] = useState('');
  const rows = useMemo(() => {
    const s = query.trim().toLowerCase();
    return list.items.filter((x) => !s || x.name.toLowerCase().includes(s));
  }, [list.items, query]);
  const narrowed = !!query.trim();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('events.sendTest')}
            hitSlop={4}
            onPress={() => router.push('/new/event-send')}
            style={[styles.icon, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Send size={18} color={t.text} strokeWidth={2} />
          </Pressable>
          <AddButton label={tr('events.newTitle')} onPress={() => router.push('/new/event')} />
        </View>
      </TopBar>
      <View style={styles.header}>
        <Title
          title={tr('events.title')}
          subtitle={
            list.data
              ? tr(list.hasNextPage ? 'events.countMore' : 'events.count', { count: list.items.length })
              : undefined
          }
        />
        <SearchField value={query} onChange={setQuery} placeholder={tr('events.search')} />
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
            error={list.isError && tr('events.loadError')}
            onRetry={() => list.refetch()}
            empty={query ? tr('events.noMatch') : tr('events.empty')}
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

function Row({ item, first, last }: { item: EventDef; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const fields = Object.keys(item.schema ?? {}).length;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/new/event', params: { name: item.name } })}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.mono }}>
            {item.name}
          </Text>
          <Text variant="caption" muted numberOfLines={1}>
            {fields ? tr('events.fields', { count: fields }) : tr('events.noSchema')}
          </Text>
        </View>
        <Text variant="caption" muted>
          {editedLabel(tr, item.updated_at)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
