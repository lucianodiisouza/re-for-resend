import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chips, Pill, cardRow, divider } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { ErrorScreen } from '@/components/error-screen';
import { SkeletonDetail, SkeletonRows } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import {
  broadcastColors,
  broadcastGroup,
  useBroadcast,
  useCancelBroadcast,
  useSegmentCounts,
  useSegments,
  useTopics,
} from '@/features/audience';
import type { ClickedLink, Recipient } from '@/api/resend';
import { useClickedLinks, useDeleteBroadcast, useDuplicateBroadcast, useRecipients } from '@/features/actions';
import { useSendBroadcast } from '@/features/create';
import { parseApiDate } from '@/features/emails';
import { useBroadcastActivity } from '@/features/live-activity';
import { track } from '@/lib/analytics';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { guard } from '@/lib/biometric';

export default function BroadcastScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useBroadcast(id);
  const segments = useSegments();
  const counts = useSegmentCounts();
  const topics = useTopics();
  const cancel = useCancelBroadcast();
  const send = useSendBroadcast();
  const dup = useDuplicateBroadcast();
  const del = useDeleteBroadcast();
  const b = q.data;
  const total = b?.segment_id ? counts.data?.by[b.segment_id] : undefined;
  useBroadcastActivity(b, total);
  const showRecipients = !!b && ['sent', 'sending'].includes(broadcastGroup(b.status));
  const [recType, setRecType] = useState<RecipientType>('delivered');
  const rec = useRecipients(showRecipients ? id : undefined, recType);
  const recRows = showRecipients ? (rec.data?.pages ?? []).flatMap((p) => p.data) : [];
  const links = useClickedLinks(showRecipients ? id : undefined);

  if (!b) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        {q.isError ? (
          <ErrorScreen
            title={tr('broadcasts.loadError')}
            error={q.error}
            failedAt={q.errorUpdatedAt}
            onRetry={() => q.refetch()}
          />
        ) : (
          <SkeletonDetail />
        )}
      </View>
    );
  }

  const group = broadcastGroup(b.status);
  const c = broadcastColors(t, b.status);
  const segment = segments.data?.find((s) => s.id === b.segment_id);
  const topic = topics.data?.find((p) => p.id === b.topic_id);
  const date = (s: string | null) => (s ? formatDateTime(parseApiDate(s)) : null);
  const replyTo = Array.isArray(b.reply_to) ? b.reply_to.join(', ') : b.reply_to;

  const info = [
    { label: tr('broadcasts.from'), value: b.from, sensitive: true },
    { label: tr('broadcasts.replyTo'), value: replyTo, sensitive: true },
    {
      label: tr('broadcasts.segment'),
      value: segment ? [segment.name, total != null ? formatNumber(total) : null].filter(Boolean).join(' · ') : null,
      sensitive: true,
    },
    { label: tr('broadcasts.topic'), value: topic?.name, sensitive: true },
    { label: tr('broadcasts.sentAt'), value: date(b.sent_at), mono: true },
    { label: tr('broadcasts.scheduledFor'), value: group === 'scheduled' ? date(b.scheduled_at) : null, mono: true },
    { label: tr('broadcasts.createdAt'), value: date(b.created_at), mono: true },
  ].filter((i) => !!i.value);

  // Sending reaches the whole segment and cannot be pulled back once it starts.
  const confirmSend = () =>
    Alert.alert(tr('newBroadcast.confirmSend'), tr('newBroadcast.confirmSendBody', { segment: segment?.name ?? '' }), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('newBroadcast.send'),
        onPress: () => send.mutate({ id: b.id }, { onError: (e) => Alert.alert(tr('newBroadcast.error'), e.message) }),
      },
    ]);

  // The copy is a draft with the same content and audience, opened right away for editing on the dashboard.
  const doDuplicate = () =>
    dup.mutate(b.id, {
      onSuccess: (r) => router.replace({ pathname: '/broadcast/[id]', params: { id: r.id } }),
      onError: (e) => Alert.alert(tr('broadcasts.cancelError'), e.message),
    });

  const confirmDelete = () =>
    Alert.alert(tr('broadcasts.deleteTitle'), tr('broadcasts.deleteBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('broadcasts.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          del.mutate(b.id, {
            onSuccess: () => router.back(),
            onError: (e) => Alert.alert(tr('broadcasts.cancelError'), e.message),
          }),
      },
    ]);

  const confirmCancel = () =>
    Alert.alert(tr('broadcasts.cancelTitle'), tr('broadcasts.cancelBody'), [
      { text: tr('broadcasts.keep'), style: 'cancel' },
      {
        text: tr('broadcasts.cancelSend'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          cancel.mutate(b.id, { onError: () => Alert.alert(tr('broadcasts.cancelError')) }),
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        {group === 'draft' && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/new/broadcast', params: { id: b.id } })}
            hitSlop={8}
            style={styles.edit}>
            <Text variant="bodyMedium">{tr('broadcasts.edit')}</Text>
          </Pressable>
        )}
      </TopBar>
      <FlatList
        data={recRows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <PullRefresh
            onRefresh={() =>
              Promise.all([q.refetch(), showRecipients ? rec.refetch() : null, showRecipients ? links.refetch() : null])
            }
          />
        }
        onEndReached={() => rec.hasNextPage && !rec.isFetchingNextPage && rec.fetchNextPage()}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={{ gap: 8, alignItems: 'flex-start' }}>
              <Pill label={tr(`broadcasts.status.${group}`)} fg={c.fg} bg={c.bg} caps />
              <Text variant="detailTitle" sensitive accessibilityRole="header">
                {b.name || tr('broadcasts.untitled')}
              </Text>
              {!!b.subject && (
                <Text sensitive muted>
                  {b.subject}
                </Text>
              )}
              {!!b.preview_text && (
                <Text variant="secondary" sensitive muted numberOfLines={2}>
                  {b.preview_text}
                </Text>
              )}
            </View>

            <Group>
              {info.map((i, n) => (
                <Row
                  key={i.label}
                  label={i.label}
                  meta={i.value ?? undefined}
                  mono={i.mono}
                  sensitive={i.sensitive && 'meta'}
                  last={n === info.length - 1}
                />
              ))}
            </Group>

            {showRecipients && <LinksSection q={links} />}

            {showRecipients && <RecipientsHeader type={recType} onType={setRecType} q={rec} />}
          </View>
        }
        renderItem={({ item, index }) => (
          <RecipientRow r={item} type={recType} first={index === 0} last={index === recRows.length - 1} />
        )}
        ListFooterComponent={
          <View style={styles.foot}>
            {rec.isFetchingNextPage && <SkeletonRows rows={2} h={40} />}

            <View style={styles.actions}>
              {!!b.html && (
                <Button
                  label={tr('broadcasts.viewContent')}
                  kind="secondary"
                  onPress={() => router.push({ pathname: '/email/rendered', params: { id: b.id, kind: 'broadcast' } })}
                />
              )}
              {group === 'scheduled' && <Button label={tr('broadcasts.cancelSend')} onPress={confirmCancel} />}
              {group === 'draft' && <Button label={tr('newBroadcast.send')} onPress={confirmSend} />}
            </View>
            <View style={styles.links}>
              <Pressable accessibilityRole="button" onPress={doDuplicate} disabled={dup.isPending} style={styles.link}>
                <Text>{dup.isPending ? '…' : tr('broadcasts.duplicate')}</Text>
              </Pressable>
              {group === 'draft' && (
                <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.link}>
                  <Text color={t.warn}>{tr('broadcasts.delete')}</Text>
                </Pressable>
              )}
            </View>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20 },
  head: { paddingTop: 4, gap: 20 },
  foot: { paddingTop: 20, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
  edit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  recCard: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
});

const EVENTS = ['delivered', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed'] as const;
type RecipientType = (typeof EVENTS)[number];

// Who got it, opened, clicked or bounced: the API lists recipients per event, not totals. The rows are
// the screen's own list (virtualized), so a broadcast to thousands scrolls as smoothly as one to ten.
function RecipientsHeader({
  type,
  onType,
  q,
}: {
  type: RecipientType;
  onType: (t: RecipientType) => void;
  q: ReturnType<typeof useRecipients>;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const empty = !q.isPending && !q.isError && !(q.data?.pages ?? []).some((p) => p.data.length);
  return (
    <View style={{ gap: 10, marginBottom: 10 }}>
      <Text variant="section">{tr('broadcasts.recipients')}</Text>
      <Chips
        value={type}
        onChange={onType}
        options={EVENTS.map((e) => ({ value: e, label: tr(`broadcasts.event.${e}`) }))}
      />
      {(q.isPending || q.isError || empty) && (
        <View style={[styles.recCard, { backgroundColor: t.surface, borderColor: t.border }]}>
          {q.isPending ? (
            <SkeletonRows rows={3} h={40} />
          ) : (
            <Text muted style={{ paddingVertical: 12 }}>
              {tr(q.isError ? 'broadcasts.recipientsError' : 'broadcasts.noRecipients')}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

function RecipientRow({ r, type, first, last }: { r: Recipient; type: RecipientType; first: boolean; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  return (
    <Pressable
      accessibilityRole={r.contact_id ? 'button' : undefined}
      disabled={!r.contact_id}
      onPress={() => r.contact_id && router.push({ pathname: '/contact/[id]', params: { id: r.contact_id } })}
      style={({ pressed }) => [
        ...cardRow(t, first, last),
        { marginHorizontal: 0 },
        pressed && { backgroundColor: t.fill },
      ]}>
      <View style={[styles.recRow, divider(t, last)]}>
        <Text sensitive style={{ flex: 1 }} numberOfLines={1}>
          {r.email}
        </Text>
        {type === 'clicked' && r.count != null && (
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {tr('broadcasts.clicks', { count: r.count })}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const TOP = 5;

// Which links people clicked, ranked by clicks. The first five show; the rest open on demand.
function LinksSection({ q }: { q: ReturnType<typeof useClickedLinks> }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [all, setAll] = useState(false);
  const rows = (q.data?.pages ?? []).flatMap((p) => p.data);
  if (q.isError || (!q.isPending && rows.length === 0)) return null;
  const shown = all ? rows : rows.slice(0, TOP);
  const more = !all ? rows.length > TOP || q.hasNextPage : q.hasNextPage;
  return (
    <View style={{ gap: 10 }}>
      <Text variant="section">{tr('broadcasts.links')}</Text>
      <View style={[styles.recCard, { backgroundColor: t.surface, borderColor: t.border }]}>
        {q.isPending ? (
          <SkeletonRows rows={2} h={40} />
        ) : (
          shown.map((l, i) => <LinkRow key={l.id} l={l} last={i === shown.length - 1 && !more} />)
        )}
        {more && (
          <Pressable
            accessibilityRole="button"
            onPress={() => (all ? q.fetchNextPage() : setAll(true))}
            disabled={q.isFetchingNextPage}
            style={styles.link}>
            <Text variant="bodyMedium">{q.isFetchingNextPage ? '…' : tr('broadcasts.moreLinks')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function LinkRow({ l, last }: { l: ClickedLink; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${l.url}, ${tr('broadcasts.clicks', { count: l.clicks })}`}
      accessibilityHint={tr('broadcasts.copyLink')}
      onPress={() =>
        (track('copied', { what: 'clicked_link' }), Clipboard.setStringAsync(l.url)).then(() =>
          toast(tr('common.copied')),
        )
      }
      style={({ pressed }) => [styles.linkRow, divider(t, last), pressed && { opacity: 0.6 }]}>
      <Text variant="secondary" sensitive numberOfLines={2} style={{ flex: 1, fontFamily: fonts.mono }}>
        {l.url}
      </Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="secondary" style={{ fontFamily: fonts.monoMedium }}>
          {formatNumber(l.clicks)}
        </Text>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {tr('broadcasts.uniqueClicks', { count: l.unique_clicks, n: formatNumber(l.unique_clicks) })}
        </Text>
      </View>
    </Pressable>
  );
}
