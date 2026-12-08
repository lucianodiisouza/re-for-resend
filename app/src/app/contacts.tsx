import { router, useLocalSearchParams } from 'expo-router';
import { Check, Ellipsis } from 'lucide-react-native';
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
import { toast } from '@/components/toast';
import { contactName, useContactLookup, useContacts, useSegmentCounts, useSegments } from '@/features/audience';
import { useBulkDeleteContacts } from '@/features/contact-bulk';
import { guard } from '@/lib/biometric';
import { formatNumber } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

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
  // Selection mode (a long press or "Select"): rows toggle instead of opening, for batch delete.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const bulk = useBulkDeleteContacts();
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

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const startSelecting = (id?: string) => {
    setSelecting(true);
    setPicked(new Set(id ? [id] : []));
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const allPicked = rows.length > 0 && rows.every((c) => picked.has(c.id));
  const pickAll = () =>
    setPicked((p) => {
      const n = new Set(p);
      for (const c of rows) {
        if (allPicked) n.delete(c.id);
        else n.add(c.id);
      }
      return n;
    });

  const run = (ids: string[]) =>
    bulk.mutate(ids, {
      onSuccess: ({ deleted, failed, cancelled }) => {
        const done = new Set(deleted);
        // What failed, and what a stop left untouched, stays selected for another try.
        const left = ids.filter((id) => !done.has(id));
        setPicked(new Set(left));
        if (!left.length) setSelecting(false);
        const n = formatNumber(deleted.length);
        if (cancelled) toast(tr('contactBulk.stopped', { n }), { kind: 'warn' });
        else if (failed.length)
          toast(tr('contactBulk.partial', { n, failed: formatNumber(failed.length) }), { kind: 'warn' });
        else toast(tr('contactBulk.deleted', { count: deleted.length, n }));
      },
      onError: (e) => Alert.alert(tr('contactBulk.error'), e.message),
    });
  const confirmDelete = () => {
    const ids = [...picked];
    const n = formatNumber(ids.length);
    Alert.alert(tr('contactBulk.confirmTitle', { count: ids.length, n }), tr('contactBulk.confirmBody'), [
      { text: tr('contactBulk.cancel'), style: 'cancel' },
      {
        text: tr('contactBulk.delete', { count: ids.length, n }),
        style: 'destructive',
        onPress: async () => (await guard(tr('lock.confirm'))) && run(ids),
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        {selecting ? (
          <Pressable
            accessibilityRole="button"
            disabled={bulk.isPending}
            onPress={stopSelecting}
            style={[styles.textButton, bulk.isPending && { opacity: 0.4 }]}>
            <Text variant="bodyMedium">{tr('contactBulk.done')}</Text>
          </Pressable>
        ) : (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={!list.items.length}
              onPress={() => startSelecting()}
              style={[styles.textButton, !list.items.length && { opacity: 0.4 }]}>
              <Text variant="bodyMedium">{tr('contactBulk.select')}</Text>
            </Pressable>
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
        )}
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
        {selecting && (
          <Pressable
            accessibilityRole="button"
            disabled={bulk.isPending || !rows.length}
            onPress={pickAll}
            hitSlop={8}
            style={styles.pickAll}>
            <Text variant="secondary" style={{ fontFamily: fonts.medium }}>
              {allPicked ? tr('contactBulk.clearAll') : tr('contactBulk.selectAll')}
            </Text>
          </Pressable>
        )}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(c) => c.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        extraData={picked}
        contentContainerStyle={{ paddingBottom: selecting ? 24 : insets.bottom + 24, flexGrow: 1 }}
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
        renderItem={({ item, index }) => (
          <Row
            item={item}
            first={index === 0}
            last={index === rows.length - 1}
            selecting={selecting}
            checked={picked.has(item.id)}
            onToggle={bulk.isPending ? undefined : () => toggle(item.id)}
            // Always set: a press that turns selection on must not end in the toggle that replaces it.
            onLongPress={
              selecting ? (bulk.isPending ? undefined : () => toggle(item.id)) : () => startSelecting(item.id)
            }
          />
        )}
      />
      {selecting && (
        <View
          style={[
            styles.bar,
            { paddingBottom: insets.bottom + 12, backgroundColor: t.surface, borderColor: t.divider },
          ]}>
          {bulk.isPending ? (
            <>
              <Text variant="secondary" style={{ flex: 1 }} accessibilityLiveRegion="polite">
                {bulk.progress
                  ? tr('contactBulk.progress', {
                      done: formatNumber(bulk.progress.done),
                      total: formatNumber(bulk.progress.total),
                    })
                  : ''}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={bulk.cancel}
                style={[styles.barButton, { borderColor: t.border }]}>
                <Text variant="bodyMedium">{tr('contactBulk.stop')}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text variant="secondary" muted={!picked.size} style={{ flex: 1 }}>
                {picked.size
                  ? tr('contactBulk.selected', { count: picked.size, n: formatNumber(picked.size) })
                  : tr('contactBulk.none')}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={!picked.size}
                onPress={confirmDelete}
                style={[
                  styles.barButton,
                  { backgroundColor: t.warnBg, borderColor: t.warnBg },
                  !picked.size && { opacity: 0.4 },
                ]}>
                <Text variant="bodyMedium" color={t.warn}>
                  {picked.size
                    ? tr('contactBulk.delete', { count: picked.size, n: formatNumber(picked.size) })
                    : tr('contactBulk.deleteNone')}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      )}
    </View>
  );
}

function Row({
  item,
  first,
  last,
  selecting,
  checked,
  onToggle,
  onLongPress,
}: {
  item: Contact;
  first: boolean;
  last: boolean;
  selecting: boolean;
  checked: boolean;
  onToggle?: () => void;
  onLongPress?: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const name = contactName(item);
  const status = item.unsubscribed ? tr('contacts.unsubscribed') : tr('contacts.subscribed');
  return (
    <Pressable
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked, disabled: !onToggle } : undefined}
      accessibilityLabel={[name, item.email, status].filter(Boolean).join(', ')}
      disabled={selecting && !onToggle}
      onPress={selecting ? onToggle : () => router.push({ pathname: '/contact/[id]', params: { id: item.id } })}
      onLongPress={onLongPress}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        {selecting && (
          <View
            style={[
              styles.check,
              checked ? { backgroundColor: t.selBg, borderColor: t.selBg } : { borderColor: t.border },
            ]}>
            {checked && <Check size={14} color={t.selFg} strokeWidth={2.5} />}
          </View>
        )}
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
  textButton: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  pickAll: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
