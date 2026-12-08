import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ContactImport } from '@/api/resend';
import { ListFooter, ListState, Pill, Title, cardRow, divider } from '@/components/controls';
import { ImportBar } from '@/components/import-progress';
import { AddButton, TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { Text } from '@/components/text';
import { countsLine, importColors, importProgress, useContactImports } from '@/features/contact-data';
import { parseApiDate } from '@/features/emails';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

// CSV imports into the team's contacts, newest first. Running ones refresh on their own.
export default function ContactImports() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const list = useContactImports();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('contactData.newImport')} onPress={() => router.push('/new/contact-import')} />
      </TopBar>
      <FlatList
        data={list.items}
        keyExtractor={(i) => i.id}
        ListHeaderComponent={
          <View style={styles.header}>
            <Title title={tr('contactData.importsTitle')} />
          </View>
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<PullRefresh onRefresh={() => list.refetch()} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <ListState
            pending={list.isPending}
            error={list.isError && tr('contactData.loadImportsError')}
            onRetry={() => list.refetch()}
            empty={tr('contactData.noImports')}
          />
        }
        ListFooterComponent={
          <ListFooter
            loading={list.isFetchingNextPage}
            narrowed={false}
            hasMore={list.hasNextPage}
            searched={list.items.length}
            onLoadMore={list.loadMore}
          />
        }
        renderItem={({ item, index }) => (
          <ImportRow item={item} first={index === 0} last={index === list.items.length - 1} />
        )}
      />
    </View>
  );
}

function ImportRow({ item, first, last }: { item: ContactImport; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = importColors(t, item.status);
  const progress = item.status === 'in_progress' ? importProgress(item) : null;
  const counts = countsLine(tr, item);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/contact-import/[id]', params: { id: item.id } })}
      style={({ pressed }) => [...cardRow(t, first, last), pressed && { backgroundColor: t.fill }]}>
      <View style={[styles.row, divider(t, last)]}>
        <View style={styles.line}>
          <Text variant="secondary" style={{ flex: 1, fontFamily: fonts.mono }} numberOfLines={1}>
            {formatDateTime(parseApiDate(item.created_at))}
          </Text>
          <Pill label={tr(`contactData.status.${item.status}`)} fg={c.fg} bg={c.bg} />
        </View>
        {!!counts && (
          <Text variant="caption" muted numberOfLines={2} style={{ fontFamily: fonts.mono }}>
            {counts}
          </Text>
        )}
        {progress && <ImportBar ratio={progress.ratio} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12 },
  row: { paddingVertical: 12, gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
