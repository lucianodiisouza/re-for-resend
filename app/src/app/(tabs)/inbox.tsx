import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  Bell,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Inbox as InboxIcon,
  SlidersHorizontal,
  Tag,
  Users,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Folder, Inbox, Thread } from '@/api/inboxes';
import { Avatar, LabelPill } from '@/components/avatar';
import { ErrorScreen } from '@/components/error-screen';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button, Card, Screen } from '@/components/ui';
import { cardRow, divider, SearchField } from '@/components/controls';
import { AddButton } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import {
  noAccess,
  parseAddress,
  saveInbox,
  savedInbox,
  useDrafts,
  useInboxes,
  usePrefetchThread,
  useSearchThreads,
  useThreads,
} from '@/features/inbox';
import { daysAgo, formatDay, formatTime } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { track } from '@/lib/analytics';

// 'drafts' is not a thread folder: it lists the inbox's unsent drafts.
type View_ = Folder | 'drafts';
const FOLDERS: View_[] = ['inbox', 'drafts', 'sent', 'archive', 'spam'];

// The dashboard fills the name with the address by default, which would print it twice.
const named = (i: Inbox) => !!i.name && i.name !== i.email_address;

export default function InboxTab() {
  const { t: tr } = useTranslation();
  const inboxes = useInboxes();

  if (inboxes.isPending) {
    return (
      <Screen>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('inbox.title')}
        </Text>
        <SkeletonList flush />
      </Screen>
    );
  }
  if (inboxes.isError) {
    if (noAccess(inboxes.error)) return <BetaGate />;
    return (
      <Screen>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('inbox.title')}
        </Text>
        <ErrorScreen
          inline
          title={tr('inbox.loadError')}
          error={inboxes.error}
          failedAt={inboxes.errorUpdatedAt}
          onRetry={() => inboxes.refetch()}
        />
      </Screen>
    );
  }
  if (!inboxes.data.length) {
    // Pulling down also picks up an inbox created on the dashboard.
    return (
      <Screen refreshControl={<PullRefresh onRefresh={() => inboxes.refetch()} />}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('inbox.title')}
        </Text>
        <Text muted>{tr('inbox.noInboxes')}</Text>
        <View style={{ flexDirection: 'row' }}>
          <Button label={tr('inboxes.new')} onPress={() => router.push('/new/inbox')} />
        </View>
      </Screen>
    );
  }
  return <InboxView />;
}

function InboxView() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const inboxes = useInboxes();
  const list = inboxes.data ?? [];
  const [selected, setSelected] = useState(() => savedInbox());
  const inbox = list.find((i) => i.id === selected) ?? list[0];
  const [view, setView] = useState<View_>('inbox');
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const folder: Folder = view === 'drafts' ? 'inbox' : view;
  const threads = useThreads(inbox?.id, folder);
  const drafts = useDrafts(view === 'drafts' ? inbox?.id : undefined);
  const prefetch = usePrefetchThread(inbox?.id);
  // While the list moves, a finger on a row is scrolling, not choosing: no prefetch then.
  const moving = useRef(false);
  const still = () => (moving.current = false);
  const scrolling = {
    onScrollBeginDrag: () => (moving.current = true),
    onMomentumScrollBegin: () => (moving.current = true),
    onScrollEndDrag: still,
    onMomentumScrollEnd: still,
  };
  const searched = useDebounced(query);
  const search = useSearchThreads(inbox?.id, searched);
  const searching = query.trim().length >= 2;
  const listed = useMemo(() => (threads.data?.pages ?? []).flatMap((p) => p.data), [threads.data]);
  const rows = searching ? (search.data ?? []) : listed;
  const compose = () => router.push({ pathname: '/mail/compose', params: { inbox: inbox.id } });

  const pick = (id: string) => {
    saveInbox(id);
    setSelected(id);
    setPicker(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('inbox.switchInbox')}
          onPress={() => setPicker(true)}
          style={{ alignSelf: 'stretch', gap: 2, paddingRight: 52 }}>
          <View style={styles.titleRow}>
            <Text
              variant="screenTitle"
              accessibilityRole="header"
              numberOfLines={1}
              sensitive={named(inbox)}
              style={{ flexShrink: 1 }}>
              {named(inbox) ? inbox.name : tr('inbox.title')}
            </Text>
            <ChevronDown size={20} color={t.muted} strokeWidth={2} />
          </View>
          <Text variant="secondary" sensitive muted numberOfLines={1}>
            {inbox.email_address}
            {inbox.unread > 0 ? ` · ${tr('inbox.unread', { count: inbox.unread })}` : ''}
          </Text>
        </Pressable>
        <View style={[styles.add, { top: insets.top + 12 }]}>
          <AddButton label={tr('compose.title')} onPress={compose} />
        </View>
        <SearchField value={query} onChange={setQuery} placeholder={tr('mail.search')} />
        {!searching && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {FOLDERS.map((f) => {
              const on = f === view;
              return (
                <Pressable
                  key={f}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setView(f)}
                  hitSlop={{ top: 4, bottom: 4 }}
                  style={[
                    styles.chip,
                    { backgroundColor: on ? t.selBg : t.surface, borderColor: on ? t.selBg : t.border },
                  ]}>
                  <Text variant="secondary" color={on ? t.selFg : t.text} numberOfLines={1}>
                    {tr(`inbox.folder.${f}`)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {view === 'drafts' && !searching ? (
        <FlatList
          data={drafts.data ?? []}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          refreshControl={<PullRefresh onRefresh={() => drafts.refetch()} />}
          ListEmptyComponent={
            drafts.isPending ? (
              <SkeletonList />
            ) : (
              <View style={styles.empty}>
                <Text muted>{drafts.isError ? tr('inbox.loadError') : tr('mail.noDrafts')}</Text>
              </View>
            )
          }
          renderItem={({ item, index }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/mail/compose', params: { inbox: inbox.id, draft: item.id } })}
              style={({ pressed }) => [
                ...cardRow(t, index === 0, index === (drafts.data?.length ?? 0) - 1),
                pressed && { backgroundColor: t.fill },
              ]}>
              <View style={[{ paddingVertical: 12, gap: 3 }, divider(t, index === (drafts.data?.length ?? 0) - 1)]}>
                <View style={styles.draftLine}>
                  <Text variant="bodyMedium" sensitive numberOfLines={1} style={{ flex: 1 }}>
                    {item.to.join(', ') || tr('mail.noRecipient')}
                  </Text>
                  <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                    {when(Date.parse(item.updated_at), tr('emails.yesterday'))}
                  </Text>
                </View>
                <Text variant="secondary" sensitive numberOfLines={1}>
                  {item.subject || tr('mail.noSubject')}
                </Text>
                {!!item.snippet && (
                  <Text variant="caption" sensitive muted numberOfLines={1}>
                    {item.snippet}
                  </Text>
                )}
              </View>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          refreshControl={<PullRefresh onRefresh={() => Promise.all([threads.refetch(), inboxes.refetch()])} />}
          onEndReached={() =>
            !searching && threads.hasNextPage && !threads.isFetchingNextPage && threads.fetchNextPage()
          }
          onEndReachedThreshold={0.5}
          {...scrolling}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            (searching ? search.isPending : threads.isPending) ? (
              <SkeletonList />
            ) : (
              <View style={styles.empty}>
                <Text muted>
                  {(searching ? search.isError : threads.isError)
                    ? tr('inbox.loadError')
                    : searching
                      ? tr('mail.noResults')
                      : tr('inbox.empty')}
                </Text>
              </View>
            )
          }
          ListFooterComponent={
            threads.isFetchingNextPage ? <ActivityIndicator color={t.muted} style={{ marginTop: 16 }} /> : undefined
          }
          renderItem={({ item, index }) => (
            <ThreadRow
              item={item}
              first={index === 0}
              last={index === rows.length - 1}
              self={inbox.email_address}
              onHold={() => !moving.current && prefetch(item.id)}
              onPress={() => router.push({ pathname: '/thread/[id]', params: { id: item.id, inbox: inbox.id } })}
            />
          )}
        />
      )}

      <Modal visible={picker} transparent animationType="fade" onRequestClose={() => setPicker(false)}>
        <Pressable style={[styles.scrim, { backgroundColor: t.scrim }]} onPress={() => setPicker(false)}>
          {/* Reference: lt-InboxSwitcher. */}
          <Pressable
            accessibilityViewIsModal
            style={[styles.sheet, { backgroundColor: t.surface, paddingBottom: insets.bottom + 12 }]}>
            <View style={[styles.handle, { backgroundColor: t.fill }]} />
            <Text style={styles.sheetTitle} accessibilityRole="header">
              {tr('inboxes.title')}
            </Text>
            <View style={[styles.sheetList, { borderColor: t.border }]}>
              {list.map((i, n) => {
                const on = i.id === inbox.id;
                return (
                  <Pressable
                    key={i.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => pick(i.id)}
                    style={({ pressed }) => [
                      styles.sheetRow,
                      n < list.length - 1 && { borderBottomWidth: 1, borderColor: t.divider },
                      pressed && { opacity: 0.6 },
                    ]}>
                    <View style={[styles.sheetIcon, { backgroundColor: on ? t.priBg : t.fill }]}>
                      <InboxIcon size={18} color={on ? t.priFg : t.text} strokeWidth={2} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="bodyMedium" sensitive numberOfLines={1}>
                        {i.email_address}
                      </Text>
                      {named(i) && (
                        <Text variant="secondary" sensitive muted numberOfLines={1}>
                          {i.name}
                        </Text>
                      )}
                    </View>
                    {i.unread > 0 && (
                      <View style={[styles.sheetCount, { backgroundColor: t.fill }]}>
                        <Text variant="caption" style={{ fontFamily: fonts.monoMedium }}>
                          {i.unread}
                        </Text>
                      </View>
                    )}
                    <View style={{ width: 20, alignItems: 'center' }}>
                      {on && <Check size={20} color={t.text} strokeWidth={2} />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {/* Tools of the selected inbox: its labels and its agent. */}
            {(
              [
                { Icon: Tag, label: tr('inboxTools.labels'), path: '/labels' },
                { Icon: Bot, label: tr('inboxTools.agent'), path: '/inbox-agent' },
              ] as const
            ).map(({ Icon, label, path }) => (
              <Pressable
                key={path}
                accessibilityRole="button"
                onPress={() => {
                  setPicker(false);
                  router.push({ pathname: path, params: { inbox: inbox.id } });
                }}
                style={({ pressed }) => [
                  styles.manage,
                  { backgroundColor: t.surface, borderColor: t.border },
                  pressed && { opacity: 0.6 },
                ]}>
                <Icon size={18} color={t.text} strokeWidth={2} />
                <Text variant="bodyMedium" style={{ flex: 1 }}>
                  {label}
                </Text>
                <ChevronRight size={16} color={t.muted} strokeWidth={2} />
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPicker(false);
                router.push('/inboxes');
              }}
              style={({ pressed }) => [
                styles.manage,
                { backgroundColor: t.surface, borderColor: t.border },
                pressed && { opacity: 0.6 },
              ]}>
              <SlidersHorizontal size={18} color={t.text} strokeWidth={2} />
              <Text variant="bodyMedium" style={{ flex: 1 }}>
                {tr('inboxes.manage')}
              </Text>
              <ChevronRight size={16} color={t.muted} strokeWidth={2} />
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function when(ms: number, yesterday: string) {
  const d = daysAgo(ms);
  return d === 0 ? formatTime(ms) : d === 1 ? yesterday : formatDay(ms);
}

function ThreadRow({
  item,
  first,
  last,
  self,
  onHold,
  onPress,
}: {
  item: Thread;
  first: boolean;
  last: boolean;
  self: string;
  onHold: () => void;
  onPress: () => void;
}) {
  const { t } = useTheme();
  // Prefetch once the finger has rested on the row for a moment: a scroll that starts on a row ends the
  // press before then, so flicking through the list costs no requests.
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const release = () => clearTimeout(hold.current);
  useEffect(() => release, []);
  const { t: tr } = useTranslation();
  // `from` is the thread's latest sender, which is the inbox itself after a reply (and always in Sent).
  // The row is about the other party, so it falls back to the first recipient then.
  const from = parseAddress(item.from);
  const who = from.address.toLowerCase() === self.toLowerCase() ? parseAddress(item.to[0]) : from;
  const unread = !item.read;
  const weight = unread ? fonts.semibold : fonts.regular;
  const time = when(Date.parse(item.received_at), tr('inbox.yesterday'));
  // The unread dot is color only: VoiceOver hears it as a word.
  const a11y = [
    unread && tr('inbox.unreadThread'),
    who.name || who.address,
    item.subject || '—',
    item.email_count > 1 && tr('inbox.messages', { count: item.email_count }),
    ...item.labels.map((l) => l.name),
    time,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPressIn={() => {
        release();
        hold.current = setTimeout(onHold, 90);
      }}
      onPressOut={release}
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowWrap,
        { backgroundColor: pressed ? t.fill : t.surface, borderColor: t.border },
        first && styles.rowFirst,
        last && styles.rowLast,
      ]}>
      <View style={[styles.row, !last && { borderBottomWidth: 1, borderColor: t.divider }]}>
        <Avatar name={who.name} seed={who.address} unread={unread} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={styles.line}>
            <Text variant="body" sensitive numberOfLines={1} style={{ flex: 1, fontFamily: weight }}>
              {who.name}
              {item.email_count > 1 ? <Text muted>{`  ${item.email_count}`}</Text> : null}
            </Text>
            <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
              {time}
            </Text>
          </View>
          <View style={styles.line}>
            <Text sensitive numberOfLines={1} style={{ flex: 1, fontSize: 14, fontFamily: weight }}>
              {item.subject || '—'}
            </Text>
            {item.labels.slice(0, 1).map((l) => (
              <LabelPill key={l.id} label={l} />
            ))}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

function BetaGate() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const perks = [
    { Icon: InboxIcon, title: tr('inbox.beta.p1'), sub: tr('inbox.beta.p1sub') },
    { Icon: Bell, title: tr('inbox.beta.p2'), sub: tr('inbox.beta.p2sub') },
    { Icon: Users, title: tr('inbox.beta.p3'), sub: tr('inbox.beta.p3sub') },
  ];
  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('inbox.title')}
        </Text>
        <Text variant="secondary" muted>
          {tr('inbox.beta.subtitle')}
        </Text>
      </View>
      <Card style={{ padding: 20, gap: 18 }}>
        <View style={[styles.badge, { backgroundColor: t.warnBg }]}>
          <Text variant="caption" color={t.warn} style={{ fontFamily: fonts.medium }}>
            {tr('inbox.beta.badge')}
          </Text>
        </View>
        <View style={{ gap: 6 }}>
          <Text variant="header">{tr('inbox.beta.title')}</Text>
          <Text variant="secondary" muted style={{ lineHeight: 19 }}>
            {tr('inbox.beta.body')}
          </Text>
        </View>
        <View style={{ gap: 12 }}>
          <Text variant="section">{tr('inbox.beta.when')}</Text>
          {perks.map(({ Icon, title, sub }) => (
            <View key={title} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Icon size={18} color={t.muted} strokeWidth={2} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyMedium">{title}</Text>
                <Text variant="secondary" muted>
                  {sub}
                </Text>
              </View>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Button
            label={tr('inbox.beta.cta')}
            onPress={() => {
              track('link_opened', { target: 'resend_labs' });
              WebBrowser.openBrowserAsync('https://resend.com/settings/labs');
            }}
          />
        </View>
      </Card>
      <Text variant="caption" muted>
        {tr('inbox.beta.note')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  add: { position: 'absolute', right: 8 },
  draftLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { paddingHorizontal: 20, paddingBottom: 12, gap: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  rowWrap: { marginHorizontal: 16, paddingHorizontal: 14, borderLeftWidth: 1, borderRightWidth: 1 },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  rowLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 13 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 32 },
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 8, gap: 14 },
  handle: { alignSelf: 'center', width: 36, height: 5, borderRadius: radius.chip },
  sheetTitle: { fontFamily: fonts.semibold, fontSize: 20, letterSpacing: -0.4 },
  sheetList: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 64 },
  sheetIcon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sheetCount: {
    minWidth: 24,
    borderRadius: radius.chip,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignItems: 'center',
  },
  manage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.button,
    paddingHorizontal: 14,
  },
  badge: { alignSelf: 'flex-start', borderRadius: radius.chip, paddingHorizontal: 10, paddingVertical: 4 },
});
