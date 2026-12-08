import { router } from 'expo-router';
import { Circle, CircleCheck } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Suppression } from '@/api/resend';
import { Chips, ListFooter, ListState, SearchField, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { isEmail } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import {
  useRemoveSuppression,
  useRemoveSuppressions,
  useSuppressionLookup,
  useSuppressions,
  type SuppressionFilter,
} from '@/features/audience';
import { parseApiDate } from '@/features/emails';
import { formatDay, formatNumber } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';
import { guard } from '@/lib/biometric';

const FILTERS: SuppressionFilter[] = ['all', 'bounce', 'complaint', 'manual'];

export default function Suppressions() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const list = useSuppressions();
  const [filter, setFilter] = useState<SuppressionFilter>('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string>();
  // null: browsing; a set: picking rows to remove together.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const removeMany = useRemoveSuppressions();

  const s = query.trim().toLowerCase();
  const narrowed = !!s || filter !== 'all';
  // A full address is asked to the API, so the answer covers the whole list, not just loaded pages.
  const settled = useDebounced(s);
  const exact = isEmail(settled) ? settled : null;
  const lookup = useSuppressionLookup(exact && !list.items.some((x) => x.email.toLowerCase() === exact) ? exact : null);

  const rows = useMemo(() => {
    const found = list.items.filter(
      (x) => (filter === 'all' || x.origin === filter) && (!s || x.email.toLowerCase().includes(s)),
    );
    const extra = lookup.data;
    if (extra && (filter === 'all' || extra.origin === filter) && !found.some((x) => x.id === extra.id))
      found.unshift(extra);
    return found;
  }, [list.items, filter, s, lookup.data]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allShown = rows.length > 0 && rows.every((x) => picked?.has(x.id));

  const confirmRemove = () => {
    const ids = [...(picked ?? [])];
    if (!ids.length) return;
    Alert.alert(
      tr('suppressions.removeManyTitle', { count: ids.length, n: formatNumber(ids.length) }),
      tr('suppressions.removeManyBody'),
      [
        { text: tr('suppressions.cancel'), style: 'cancel' },
        {
          text: tr('suppressions.remove'),
          style: 'destructive',
          onPress: async () =>
            (await guard(tr('lock.confirm'))) &&
            removeMany.mutate(ids, {
              onSuccess: (r) => {
                setPicked(null);
                if (r.failed.length)
                  Alert.alert(
                    tr('suppressions.removed', { count: r.ok }),
                    tr('suppressions.partialBody', { count: r.failed.length, error: r.error ?? '' }),
                  );
                else toast(tr('suppressions.removed', { count: r.ok }));
              },
              onError: (e) => Alert.alert(tr('suppressions.removeError'), e.message),
            }),
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        {picked ? (
          <Pressable accessibilityRole="button" onPress={() => setPicked(null)} hitSlop={8} style={styles.headerAction}>
            <Text variant="bodyMedium">{tr('suppressions.done')}</Text>
          </Pressable>
        ) : (
          <View style={styles.headerRow}>
            {list.items.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => (setOpen(undefined), setPicked(new Set()))}
                hitSlop={8}
                style={styles.headerAction}>
                <Text variant="bodyMedium">{tr('suppressions.select')}</Text>
              </Pressable>
            )}
            <AddButton label={tr('suppressions.add')} onPress={() => router.push('/new/suppressions')} />
          </View>
        )}
      </TopBar>
      <View style={styles.header}>
        <Title
          title={tr('suppressions.title')}
          subtitle={
            list.data
              ? tr(list.hasNextPage ? 'suppressions.countMore' : 'suppressions.count', { count: list.items.length })
              : undefined
          }
        />
        <SearchField value={query} onChange={setQuery} placeholder={tr('suppressions.search')} />
        <Chips
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((f) => ({ value: f, label: tr(`suppressions.filter.${f}`) }))}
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
            pending={list.isPending || lookup.isFetching}
            error={list.isError && tr('suppressions.loadError')}
            onRetry={() => list.refetch()}
            empty={filter === 'all' && !query ? tr('suppressions.empty') : tr('suppressions.noMatch')}
          />
        }
        ListFooterComponent={
          <ListFooter
            loading={list.isFetchingNextPage}
            narrowed={narrowed && !exact}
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
            open={!picked && open === item.id}
            checked={picked ? picked.has(item.id) : undefined}
            onPress={() => (picked ? toggle(item.id) : setOpen(open === item.id ? undefined : item.id))}
            onLongPress={() => !picked && (setOpen(undefined), setPicked(new Set([item.id])))}
          />
        )}
      />
      {picked && (
        <View
          style={[styles.bar, { borderColor: t.divider, backgroundColor: t.bg, paddingBottom: insets.bottom + 12 }]}>
          <Pressable
            accessibilityRole="button"
            disabled={!rows.length}
            onPress={() => setPicked(allShown ? new Set() : new Set(rows.map((x) => x.id)))}
            hitSlop={8}
            style={styles.headerAction}>
            <Text variant="bodyMedium">
              {allShown
                ? tr('suppressions.selectNone')
                : tr('suppressions.selectShown', { n: formatNumber(rows.length) })}
            </Text>
          </Pressable>
          <Button
            label={
              removeMany.isPending
                ? '…'
                : tr('suppressions.removeMany', { count: picked.size, n: formatNumber(picked.size) })
            }
            kind={picked.size ? 'primary' : 'secondary'}
            onPress={removeMany.isPending ? undefined : confirmRemove}
          />
        </View>
      )}
    </View>
  );
}

function Row({
  item,
  first,
  last,
  open,
  checked,
  onPress,
  onLongPress,
}: {
  item: Suppression;
  first: boolean;
  last: boolean;
  open: boolean;
  // Set while picking rows: shows the check and makes a tap pick the row.
  checked?: boolean;
  onPress: () => void;
  // Kept attached while picking: dropping it mid-gesture makes the release fire onPress and undo the pick.
  onLongPress: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const remove = useRemoveSuppression();
  const reason = tr(`suppressions.origin.${item.origin}`, { defaultValue: item.origin });
  const color = item.origin === 'manual' ? t.muted : t.warn;

  const confirm = () =>
    Alert.alert(tr('suppressions.removeTitle', { email: item.email }), tr('suppressions.removeBody'), [
      { text: tr('suppressions.cancel'), style: 'cancel' },
      {
        text: tr('suppressions.remove'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          remove.mutate(item.id, {
            onSuccess: () => toast(tr('toast.unsuppressed')),
            onError: () => Alert.alert(tr('suppressions.removeError')),
          }),
      },
    ]);

  return (
    <View style={cardRow(t, first, last)}>
      <View style={divider(t, last)}>
        <Pressable
          accessibilityState={checked === undefined ? { expanded: open } : { checked }}
          accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
          accessibilityLabel={`${item.email}, ${reason}`}
          accessibilityHint={checked === undefined ? tr('suppressions.selectHint') : undefined}
          accessibilityActions={
            checked === undefined ? [{ name: 'longpress', label: tr('suppressions.select') }] : undefined
          }
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && onLongPress()}
          onPress={onPress}
          onLongPress={onLongPress}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
          {checked !== undefined &&
            (checked ? (
              <CircleCheck size={22} color={t.text} strokeWidth={2} />
            ) : (
              <Circle size={22} color={t.muted} strokeWidth={2} />
            ))}
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text variant="bodyMedium" sensitive numberOfLines={1}>
              {item.email}
            </Text>
            <Text variant="caption" color={color} style={{ fontFamily: fonts.medium }}>
              {reason}
            </Text>
          </View>
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {formatDay(parseApiDate(item.created_at))}
          </Text>
        </Pressable>
        {open && (
          <View style={styles.detail}>
            {!!item.source_id && (
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push({ pathname: '/email/[id]', params: { id: item.source_id! } })}
                style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
                <Text variant="secondary" style={{ textDecorationLine: 'underline' }}>
                  {tr('suppressions.viewEmail')}
                </Text>
              </Pressable>
            )}
            <View style={{ flexDirection: 'row' }}>
              <Button label={tr('suppressions.remove')} kind="secondary" onPress={confirm} />
            </View>
            <Text variant="caption" muted>
              {tr('suppressions.removeHint')}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  detail: { gap: 10, paddingBottom: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  headerAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
