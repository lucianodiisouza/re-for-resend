import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Contact } from '@/api/resend';
import { Avatar } from '@/components/avatar';
import { Chips, ListState, Pill, SearchField, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { contactName, useContacts, useSegmentCounts, useSegments } from '@/features/audience';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';

const ALL = 'all';

export default function Contacts() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const counts = useSegmentCounts();
  const params = useLocalSearchParams<{ segment?: string }>();
  const [segment, setSegment] = useState(params.segment ?? ALL);
  const [query, setQuery] = useState('');
  // The segment filter runs on the server; search runs over the pages loaded for that segment.
  const list = useContacts(segment === ALL ? undefined : segment);

  const rows = useMemo(() => {
    const s = query.trim().toLowerCase();
    if (!s) return list.items;
    return list.items.filter((c) => c.email.toLowerCase().includes(s) || contactName(c).toLowerCase().includes(s));
  }, [list.items, query]);

  // Exact total from segment metrics when available; otherwise what has been loaded ("100+" while more pages exist).
  const exact = segment === ALL ? counts.data?.total : counts.data?.by[segment];
  const subtitle =
    exact != null
      ? tr('contacts.count', { count: exact, n: formatNumber(exact) })
      : list.data
        ? tr(list.hasNextPage ? 'contacts.countMore' : 'contacts.count', {
            count: list.items.length,
            n: formatNumber(list.items.length),
          })
        : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton
          label={tr('newContact.title')}
          onPress={() => router.push({ pathname: '/new/contact', params: segment === ALL ? {} : { segment } })}
        />
      </TopBar>
      <View style={styles.header}>
        <Title title={tr('contacts.title')} subtitle={subtitle} />
        <SearchField value={query} onChange={setQuery} placeholder={tr('contacts.search')} />
        {(segments.data?.length ?? 0) > 0 && (
          <Chips
            value={segment}
            onChange={setSegment}
            options={[
              { value: ALL, label: tr('contacts.allSegments') },
              ...(segments.data ?? []).map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
        )}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(c) => c.id}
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
        onEndReached={query ? undefined : list.loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <ListState
            pending={list.isPending}
            error={list.isError && tr('contacts.loadError')}
            onRetry={() => list.refetch()}
            empty={query ? tr('contacts.noMatch') : tr('contacts.empty')}
          />
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} />
          ) : query && list.hasNextPage ? (
            <View style={styles.footer}>
              <Text variant="caption" muted>
                {tr('contacts.searched', { count: list.items.length })}
              </Text>
              <Pressable accessibilityRole="button" onPress={list.loadMore} hitSlop={8}>
                <Text variant="bodyMedium">{tr('logs.loadMore')}</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        renderItem={({ item, index }) => <Row item={item} first={index === 0} last={index === rows.length - 1} />}
      />
    </View>
  );
}

function Row({ item, first, last }: { item: Contact; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const name = contactName(item);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/contact/[id]', params: { id: item.id } })}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        <Avatar name={name || item.email} seed={item.email} size={36} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {name || item.email}
          </Text>
          {!!name && (
            <Text variant="secondary" muted numberOfLines={1}>
              {item.email}
            </Text>
          )}
        </View>
        {item.unsubscribed ? (
          <Pill label={tr('contacts.unsubscribed')} fg={t.neutral} bg={t.fill} />
        ) : (
          <Pill label={tr('contacts.subscribed')} fg={t.ok} bg={t.okBg} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  footer: { alignItems: 'center', gap: 10, paddingTop: 16 },
});
