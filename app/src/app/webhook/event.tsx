import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { Copy } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { WebhookAttempt } from '@/api/resend';
import { TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { Bone, Pulse } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button } from '@/components/ui';
import { parseApiDate } from '@/features/emails';
import { useReplayWebhookEvent, useWebhookAttempts, useWebhookEvent } from '@/features/ops';
import { clock, eventColor } from '@/features/webhook-events';
import { track } from '@/lib/analytics';
import { formatAgo } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// One webhook event: its delivery status, every attempt with the endpoint's answer, the payload, and
// a replay for when the consumer was down or rejected it.
export default function WebhookEventScreen() {
  const { id, eventId, type } = useLocalSearchParams<{ id: string; eventId: string; type?: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const ev = useWebhookEvent(id, eventId);
  const attempts = useWebhookAttempts(id, eventId);
  const replay = useReplayWebhookEvent();
  const e = ev.data;
  const c = e ? eventColor(t, e.status) : null;
  const payload = e?.payload == null ? null : JSON.stringify(e.payload, null, 2);

  const confirmReplay = () =>
    Alert.alert(tr('webhooks.replayTitle'), tr('webhooks.replayBody'), [
      { text: tr('webhooks.cancel'), style: 'cancel' },
      {
        text: tr('webhooks.replay'),
        onPress: () =>
          replay.mutate(
            { id, eventId },
            {
              onSuccess: () => toast(tr('webhooks.replayed')),
              onError: (err) => Alert.alert(tr('webhooks.replayError'), err.message),
            },
          ),
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => Promise.all([ev.refetch(), attempts.refetch()])} />}>
        <View style={{ gap: 6 }}>
          <Text variant="caption" muted>
            {tr('webhooks.event')}
          </Text>
          <Text variant="detailTitle" accessibilityRole="header" style={{ fontFamily: fonts.monoMedium }}>
            {e?.type ?? type ?? ''}
          </Text>
          <Text variant="caption" muted selectable style={{ fontFamily: fonts.mono }}>
            {eventId}
          </Text>
        </View>

        {ev.isError ? (
          <Text muted>{tr('webhooks.eventError')}</Text>
        ) : !e || !c ? (
          <Pulse style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            {[40, 60, 50].map((w) => (
              <Bone key={w} w={`${w}%`} h={12} style={{ marginVertical: 4 }} />
            ))}
          </Pulse>
        ) : (
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={styles.meta}>
              <Text variant="secondary" muted>
                {tr('webhooks.status')}
              </Text>
              <View style={[styles.pill, { backgroundColor: c.bg }]}>
                <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.medium }}>
                  {tr(`webhooks.state.${e.status}`)}
                </Text>
              </View>
            </View>
            <View style={styles.meta}>
              <Text variant="secondary" muted>
                {tr('webhooks.created')}
              </Text>
              <Text variant="secondary" style={{ fontFamily: fonts.mono }}>
                {clock(parseApiDate(e.created_at))}
              </Text>
            </View>
            {!!e.next_attempt_at && (
              <View style={styles.meta}>
                <Text variant="secondary" muted>
                  {tr('webhooks.nextAttempt')}
                </Text>
                <Text variant="secondary" style={{ fontFamily: fonts.mono }}>
                  {clock(parseApiDate(e.next_attempt_at))}
                </Text>
              </View>
            )}
          </View>
        )}

        {e && (
          <Button
            kind={e.status === 'failed' ? 'primary' : 'secondary'}
            label={replay.isPending ? '…' : tr('webhooks.replay')}
            onPress={replay.isPending ? undefined : confirmReplay}
          />
        )}

        <View style={{ gap: 8 }}>
          <Text variant="section" muted>
            {tr('webhooks.attempts')}
          </Text>
          {attempts.isPending ? (
            <Pulse style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Bone w="70%" h={12} />
              <Bone w="50%" h={12} />
            </Pulse>
          ) : !attempts.data?.length ? (
            <Text variant="secondary" muted>
              {tr('webhooks.noAttempts')}
            </Text>
          ) : (
            <View style={[styles.list, { backgroundColor: t.surface, borderColor: t.border }]}>
              {attempts.data.map((a, i) => (
                <AttemptRow key={a.id} item={a} last={i === attempts.data.length - 1} />
              ))}
            </View>
          )}
        </View>

        {!!payload && (
          <View style={{ gap: 8 }}>
            <View style={styles.meta}>
              <Text variant="section" muted>
                {tr('webhooks.payload')}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('newKey.copy')}
                hitSlop={8}
                onPress={() =>
                  (track('copied', { what: 'webhook_payload' }), Clipboard.setStringAsync(payload)).then(() =>
                    toast(tr('common.copied')),
                  )
                }
                style={styles.icon}>
                <Copy size={18} color={t.text} strokeWidth={2} />
              </Pressable>
            </View>
            <View style={[styles.box, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text sensitive selectable style={styles.mono}>
                {payload.length > 20_000 ? `${payload.slice(0, 20_000)}\n…` : payload}
              </Text>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function AttemptRow({ item, last }: { item: WebhookAttempt; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const code = item.http_status_code;
  const ok = code != null && code >= 200 && code < 300;
  const fg = ok ? t.ok : t.warn;
  const bg = ok ? t.okBg : t.warnBg;
  const at = parseApiDate(item.sent_at);
  return (
    <View style={[styles.attempt, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider }]}>
      <View style={styles.meta}>
        <View style={[styles.code, { backgroundColor: bg }]}>
          <Text style={{ fontFamily: fonts.monoMedium, fontSize: 12 }} color={fg}>
            {code ?? '—'}
          </Text>
        </View>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {clock(at)} · {formatAgo(at)}
        </Text>
      </View>
      <Text variant="caption" muted={!item.response} sensitive numberOfLines={4} style={{ fontFamily: fonts.mono }}>
        {item.response?.trim() || tr('webhooks.noResponse')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  card: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 10 },
  list: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  attempt: { paddingVertical: 12, gap: 6 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  pill: { borderRadius: radius.chip, paddingHorizontal: 9, paddingVertical: 3 },
  code: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  box: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  mono: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 17 },
  icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
