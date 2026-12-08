import { router, useLocalSearchParams } from 'expo-router';
import { Ellipsis } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Contact } from '@/api/resend';
import { Avatar } from '@/components/avatar';
import { Chips, ListFooter, ListState, Pill, SearchField, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { PullRefresh } from '@/components/pull-refresh';
import { isEmail } from '@/components/form';
import { contactName, useContactLookup, useContacts, useSegmentCounts, useSegments } from '@/features/audience';
import { formatNumber } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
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

  const s = query.trim().toLowerCase();
  // A full address in "all contacts" is asked to the API, so it is found even when it sits in a page
  // that was not loaded. (Inside a segment the API cannot say whether the contact belongs to it.)
  const settled = useDebounced(s);
  const email = segment === ALL && isEmail(settled) ? settled : null;
  const lookup = useContactLookup(email && !list.items.some((c) => c.email.toLowerCase() === email) ? email : null);

  const rows = useMemo(() => {
    if (!s) return list.items;
    const found = list.items.filter(
      (c) => c.email.toLowerCase().includes(s) || contactName(c).toLowerCase().includes(s),
    );
    if (lookup.data && !found.some((c) => c.id === lookup.data!.id)) found.unshift(lookup.data);
    return found;
  }, [list.items, s, lookup.data]);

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
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('contactData.menu')}
            onPress={() =>
              Alert.alert(tr('contacts.title'), undefined, [
                { text: tr('contactData.propertiesTitle'), onPress: () => router.push('/contact-properties') },
                { text: tr('contactData.importsTitle'), onPress: () => router.push('/contact-imports') },
                { text: tr('form.cancel'), style: 'cancel' },
              ])
            }
            style={styles.menu}>
            <Ellipsis size={22} color={t.text} strokeWidth={2} />
          </Pressable>
          <AddButton
            label={tr('newContact.title')}
            onPress={() => router.push({ pathname: '/new/contact', params: segment === ALL ? {} : { segment } })}
          />
        </View>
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
              ...(segments.data ?? []).map((s) => ({ value: s.id, label: s.name, sensitive: true })),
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
        refreshControl={<PullRefresh onRefresh={() => list.refetch()} />}
        onEndReached={query ? undefined : list.loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <ListState
            pending={list.isPending || lookup.isFetching}
            error={list.isError && tr('contacts.loadError')}
            onRetry={() => list.refetch()}
            empty={query ? tr('contacts.noMatch') : tr('contacts.empty')}
          />
        }
        ListFooterComponent={
          <ListFooter
            loading={list.isFetchingNextPage}
            narrowed={!!s && !email}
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

function Row({ item, first, last }: { item: Contact; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const name = contactName(item);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, item.email, tr(item.unsubscribed ? 'contacts.unsubscribed' : 'contacts.subscribed')]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push({ pathname: '/contact/[id]', params: { id: item.id } })}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        <Avatar name={name || item.email} seed={item.email} size={36} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyMedium" sensitive numberOfLines={1}>
            {name || item.email}
          </Text>
          {!!name && (
            <Text variant="secondary" sensitive muted numberOfLines={1}>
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
  actions: { flexDirection: 'row', alignItems: 'center' },
  menu: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
});
