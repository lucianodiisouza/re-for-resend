import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { LogEntry } from '@/api/resend';
import { TopBar } from '@/components/list';
import { Bone, Pulse, SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { PullRefresh } from '@/components/pull-refresh';
import { parseApiDate } from '@/features/emails';
import { matchesLog, useLog, useLogs, type LogFilter } from '@/features/ops';
import { daysAgo, formatDay, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const FILTERS: LogFilter[] = ['all', 'errors', '429', 'POST'];

export default function Logs() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const logs = useLogs();
  const [filter, setFilter] = useState<LogFilter>('all');
  const [open, setOpen] = useState<string>();

  const loaded = useMemo(() => (logs.data?.pages ?? []).flatMap((p) => p.data), [logs.data]);
  const rows = useMemo(() => loaded.filter((l) => matchesLog(l, filter)), [loaded, filter]);
  const errors = useMemo(() => loaded.filter((l) => l.response_status >= 400).length, [loaded]);

  const loadMore = () => {
    if (logs.hasNextPage && !logs.isFetchingNextPage) logs.fetchNextPage();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <View style={styles.header}>
        <View style={{ gap: 4 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('logs.title')}
          </Text>
          {logs.data && (
            <Text variant="secondary" muted>
              {tr('logs.loaded', { count: loaded.length, n: formatNumber(loaded.length) })}
              {errors > 0 && (
                <Text variant="secondary" color={t.warn}>
                  {' · '}
                  {tr('logs.errors', { count: errors })}
                </Text>
              )}
            </Text>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((f) => {
            const on = f === filter;
            return (
              <Pressable
                key={f}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(f)}
                hitSlop={{ top: 4, bottom: 4 }}
                style={[
                  styles.chip,
                  { backgroundColor: on ? t.selBg : t.surface, borderColor: on ? t.selBg : t.border },
                ]}>
                <Text variant="secondary" color={on ? t.selFg : t.text} numberOfLines={1}>
                  {tr(`logs.filter.${f}`)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(l) => l.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<PullRefresh onRefresh={() => logs.refetch()} />}
        onEndReached={filter === 'all' ? loadMore : undefined}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          logs.isPending ? (
            <SkeletonList />
          ) : (
            <View style={styles.empty}>
              <Text muted>
                {logs.isError ? tr('logs.loadError') : filter === 'all' ? tr('logs.empty') : tr('logs.noMatch')}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          logs.isFetchingNextPage ? (
            <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} />
          ) : filter !== 'all' && logs.hasNextPage ? (
            <Pressable accessibilityRole="button" onPress={loadMore} hitSlop={8} style={styles.more}>
              <Text variant="bodyMedium">{tr('logs.loadMore')}</Text>
            </Pressable>
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <LogRow
            item={item}
            first={index === 0}
            last={index === rows.length - 1}
            open={open === item.id}
            onPress={() => setOpen(open === item.id ? undefined : item.id)}
          />
        )}
      />
    </View>
  );
}

function statusColor(t: ReturnType<typeof useTheme>['t'], code: number) {
  if (code >= 400) return { fg: t.warn, bg: t.warnBg };
  if (code >= 300) return { fg: t.info, bg: t.infoBg };
  return { fg: t.ok, bg: t.okBg };
}

// Seconds matter when matching a log to a deploy or an error report: 22:41:07.
function clock(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  const time = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  return daysAgo(ms) === 0 ? time : `${formatDay(ms)} · ${time}`;
}

function LogRow({
  item,
  first,
  last,
  open,
  onPress,
}: {
  item: LogEntry;
  first: boolean;
  last: boolean;
  open: boolean;
  onPress: () => void;
}) {
  const { t } = useTheme();
  const c = statusColor(t, item.response_status);
  return (
    <View
      style={[
        styles.rowWrap,
        { backgroundColor: t.surface, borderColor: t.border },
        first && styles.rowFirst,
        last && styles.rowLast,
      ]}>
      <View style={[!last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${item.method} ${item.endpoint}, ${item.response_status}, ${clock(parseApiDate(item.created_at))}`}
          onPress={onPress}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
          <View style={[styles.method, { backgroundColor: t.fill }]}>
            <Text style={styles.methodText}>{item.method}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text sensitive style={{ fontFamily: fonts.mono, fontSize: 13 }} numberOfLines={1}>
              {item.endpoint}
            </Text>
            <Text variant="caption" muted style={{ fontFamily: fonts.mono, fontSize: 11 }}>
              {clock(parseApiDate(item.created_at))}
            </Text>
          </View>
          <View style={[styles.code, { backgroundColor: c.bg }]}>
            <Text style={{ fontFamily: fonts.monoMedium, fontSize: 12 }} color={c.fg}>
              {item.response_status}
            </Text>
          </View>
        </Pressable>
        {open && <LogDetail item={item} />}
      </View>
    </View>
  );
}

function pretty(v: unknown) {
  if (v == null || (typeof v === 'object' && !Object.keys(v as object).length)) return null;
  const s = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
  return s.length > 4000 ? `${s.slice(0, 4000)}\n…` : s;
}

function LogDetail({ item }: { item: LogEntry }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const q = useLog(item.id);
  const res = q.data?.response_body as { name?: string; message?: string } | undefined;
  const failed = item.response_status >= 400;
  const req = pretty(q.data?.request_body);
  const body = pretty(q.data?.response_body);

  return (
    <View style={styles.detail}>
      {q.isPending ? (
        // Shaped like the request block that usually comes.
        <Pulse style={{ gap: 6 }}>
          <Bone w={56} h={10} style={{ marginVertical: 3 }} />
          <View style={[styles.box, { backgroundColor: t.bg }]}>
            {[30, 62, 48, 24].map((w) => (
              <Bone key={w} w={`${w}%`} h={10} style={{ marginVertical: 4 }} />
            ))}
          </View>
        </Pulse>
      ) : q.isError ? (
        <Text variant="secondary" muted>
          {tr('logs.detailError')}
        </Text>
      ) : (
        <>
          {failed && (res?.name || res?.message) && (
            <View style={[styles.box, { backgroundColor: t.warnBg }]}>
              {!!res?.name && (
                <Text style={styles.mono} color={t.warn}>
                  {res.name}
                </Text>
              )}
              {!!res?.message && (
                <Text sensitive style={styles.mono}>
                  {res.message}
                </Text>
              )}
            </View>
          )}
          {!!req && <Block label={tr('logs.request')} text={req} />}
          {!!body && !failed && <Block label={tr('logs.response')} text={body} />}
        </>
      )}
      {!!item.user_agent && (
        <View style={styles.pair}>
          <Text variant="secondary" muted>
            {tr('logs.userAgent')}
          </Text>
          <Text variant="secondary" numberOfLines={1} style={{ fontFamily: fonts.mono, flexShrink: 1 }}>
            {item.user_agent}
          </Text>
        </View>
      )}
    </View>
  );
}

function Block({ label, text }: { label: string; text: string }) {
  const { t } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <View style={[styles.box, { backgroundColor: t.bg }]}>
        <Text sensitive selectable style={[styles.mono, { fontSize: 11 }]}>
          {text}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 },
  chip: { borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  rowWrap: { marginHorizontal: 16, paddingHorizontal: 12, borderLeftWidth: 1, borderRightWidth: 1 },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  rowLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8 },
  method: { minWidth: 48, borderRadius: 6, paddingHorizontal: 4, paddingVertical: 3, alignItems: 'center' },
  methodText: { fontFamily: fonts.monoMedium, fontSize: 10 },
  code: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  detail: { gap: 10, paddingBottom: 12 },
  box: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  mono: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 18 },
  pair: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 32 },
  more: { alignItems: 'center', paddingTop: 16 },
});
