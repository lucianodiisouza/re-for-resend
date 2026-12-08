import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Suppression } from '@/api/resend';
import { Chips, ListFooter, ListState, SearchField, Title, cardRow, divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { Prompt } from '@/components/prompt';
import { isEmail } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { useAddSuppression } from '@/features/actions';
import { useRemoveSuppression, useSuppressionLookup, useSuppressions, type SuppressionFilter } from '@/features/audience';
import { parseApiDate } from '@/features/emails';
import { formatDay } from '@/lib/format';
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
  const [adding, setAdding] = useState(false);
  const add = useAddSuppression();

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

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('suppressions.add')} onPress={() => setAdding(true)} />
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
        refreshControl={
          <PullRefresh onRefresh={() => list.refetch()} />
        }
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
            open={open === item.id}
            onPress={() => setOpen(open === item.id ? undefined : item.id)}
          />
        )}
      />
      <Prompt
        visible={adding}
        title={tr('suppressions.add')}
        message={tr('suppressions.addBody')}
        action={tr('suppressions.addAction')}
        busy={add.isPending}
        validate={isEmail}
        input={{
          placeholder: 'ana@empresa.com',
          autoCapitalize: 'none',
          autoCorrect: false,
          keyboardType: 'email-address',
        }}
        onClose={() => setAdding(false)}
        onSubmit={(email) =>
          add.mutate(email.toLowerCase(), {
            onSuccess: () => {
              setAdding(false);
              toast(tr('toast.suppressed'));
            },
            onError: (e) => Alert.alert(tr('suppressions.removeError'), e.message),
          })
        }
      />
    </View>
  );
}

function Row({
  item,
  first,
  last,
  open,
  onPress,
}: {
  item: Suppression;
  first: boolean;
  last: boolean;
  open: boolean;
  onPress: () => void;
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
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${item.email}, ${reason}`}
          onPress={onPress}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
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
                hitSlop={6}>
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
});
