import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import {
  broadcastColors,
  broadcastGroup,
  useBroadcast,
  useCancelBroadcast,
  useSegmentCounts,
  useSegments,
  useTopics,
} from '@/features/audience';
import { useSendBroadcast } from '@/features/create';
import { parseApiDate } from '@/features/emails';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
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
  const b = q.data;

  if (!b) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        <View style={styles.center}>
          {q.isError ? <Text muted>{tr('broadcasts.loadError')}</Text> : <ActivityIndicator color={t.muted} />}
        </View>
      </View>
    );
  }

  const group = broadcastGroup(b.status);
  const c = broadcastColors(t, b.status);
  const segment = segments.data?.find((s) => s.id === b.segment_id);
  const segCount = b.segment_id ? counts.data?.by[b.segment_id] : undefined;
  const topic = topics.data?.find((p) => p.id === b.topic_id);
  const date = (s: string | null) => (s ? formatDateTime(parseApiDate(s)) : null);
  const replyTo = Array.isArray(b.reply_to) ? b.reply_to.join(', ') : b.reply_to;

  const info = [
    { label: tr('broadcasts.from'), value: b.from },
    { label: tr('broadcasts.replyTo'), value: replyTo },
    {
      label: tr('broadcasts.segment'),
      value: segment
        ? [segment.name, segCount != null ? formatNumber(segCount) : null].filter(Boolean).join(' · ')
        : null,
    },
    { label: tr('broadcasts.topic'), value: topic?.name },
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
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <RefreshControl tintColor={t.muted} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />
        }>
        <View style={{ gap: 8, alignItems: 'flex-start' }}>
          <Pill label={tr(`broadcasts.status.${group}`)} fg={c.fg} bg={c.bg} caps />
          <Text variant="detailTitle" accessibilityRole="header">
            {b.name || tr('broadcasts.untitled')}
          </Text>
          {!!b.subject && <Text muted>{b.subject}</Text>}
          {!!b.preview_text && (
            <Text variant="secondary" muted numberOfLines={2}>
              {b.preview_text}
            </Text>
          )}
        </View>

        <Group>
          {info.map((i, n) => (
            <Row key={i.label} label={i.label} meta={i.value ?? undefined} mono={i.mono} last={n === info.length - 1} />
          ))}
        </Group>

        <Text variant="secondary" muted style={{ lineHeight: 19 }}>
          {tr('broadcasts.metricsNote')}
        </Text>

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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10 },
});
