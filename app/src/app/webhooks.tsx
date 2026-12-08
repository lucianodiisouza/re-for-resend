import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Webhook } from '@/api/resend';
import { AddButton, TopBar } from '@/components/list';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { PullRefresh } from '@/components/pull-refresh';
import { parseApiDate } from '@/features/emails';
import { useDeleteWebhook, useRotateSecret } from '@/features/actions';
import { useToggleWebhook, useWebhooks } from '@/features/ops';
import { isRelayHook } from '@/lib/config';
import { formatDay } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { guard } from '@/lib/biometric';
import { track } from '@/lib/analytics';

export default function Webhooks() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const hooks = useWebhooks();
  const list = hooks.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('newHook.title')} onPress={() => router.push('/new/webhook')} />
      </TopBar>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => hooks.refetch()} />}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('webhooks.title')}
        </Text>

        {hooks.isPending ? (
          <SkeletonList rows={4} flush />
        ) : hooks.isError ? (
          <View style={{ gap: 12, alignItems: 'flex-start' }}>
            <Text muted>{tr('webhooks.loadError')}</Text>
            <Pressable accessibilityRole="button" onPress={() => hooks.refetch()} hitSlop={12}>
              <Text variant="bodyMedium">{tr('webhooks.retry')}</Text>
            </Pressable>
          </View>
        ) : list.length === 0 ? (
          <Text muted>{tr('webhooks.empty')}</Text>
        ) : (
          list.map((w) => <HookCard key={w.id} item={w} />)
        )}
      </ScrollView>
    </View>
  );
}

function host(url: string) {
  return url.replace(/^https?:\/\//, '').split('/')[0];
}

function HookCard({ item }: { item: Webhook }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const toggle = useToggleWebhook();
  const on = item.status === 'enabled';
  const rotate = useRotateSecret();
  const del = useDeleteWebhook();
  // The relay's own webhook is handled from Alertas: rotating or deleting it here would break push.
  const managed = isRelayHook(item.endpoint);

  const confirmRotate = () =>
    Alert.alert(tr('webhooks.rotateTitle'), tr('webhooks.rotateBody'), [
      { text: tr('webhooks.cancel'), style: 'cancel' },
      {
        text: tr('webhooks.rotate'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          rotate.mutate(item.id, {
            onSuccess: (r) =>
              Alert.alert(tr('webhooks.newSecret'), r.signing_secret, [
                {
                  text: tr('newKey.copy'),
                  onPress: () =>
                    (track('copied', { what: 'webhook_secret' }), Clipboard.setStringAsync(r.signing_secret)).then(() =>
                      toast(tr('common.copied')),
                    ),
                },
                { text: 'OK' },
              ]),
            onError: (e) => Alert.alert(tr('webhooks.toggleError'), e.message),
          }),
      },
    ]);

  const confirmDelete = () =>
    Alert.alert(tr('webhooks.deleteTitle', { host: host(item.endpoint) }), tr('webhooks.deleteBody'), [
      { text: tr('webhooks.cancel'), style: 'cancel' },
      {
        text: tr('webhooks.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          del.mutate(item.id, { onError: (e) => Alert.alert(tr('webhooks.toggleError'), e.message) }),
      },
    ]);

  const set = (next: boolean) => {
    const run = () =>
      toggle.mutate(
        { id: item.id, status: next ? 'enabled' : 'disabled' },
        { onError: () => Alert.alert(tr('webhooks.toggleError')) },
      );
    // Turning a webhook off silently drops events for whoever consumes it, so it asks first.
    if (next) return run();
    Alert.alert(tr('webhooks.disableTitle', { host: host(item.endpoint) }), tr('webhooks.disableBody'), [
      { text: tr('webhooks.cancel'), style: 'cancel' },
      {
        text: tr('webhooks.disable'),
        style: 'destructive',
        onPress: async () => (await guard(tr('lock.confirm'))) && run(),
      },
    ]);
  };

  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text variant="bodyMedium" sensitive numberOfLines={2}>
            {host(item.endpoint)}
          </Text>
          <Text variant="caption" sensitive muted selectable style={{ fontFamily: fonts.mono }}>
            {item.endpoint}
          </Text>
        </View>
        <Switch
          accessibilityLabel={tr('webhooks.toggle', { host: host(item.endpoint) })}
          value={on}
          onValueChange={set}
          trackColor={{ true: t.priBg, false: t.fill }}
          thumbColor={on ? t.priFg : t.surface}
          ios_backgroundColor={t.fill}
        />
      </View>

      <View style={[styles.divider, { backgroundColor: t.divider }]} />

      <View style={{ gap: 8 }}>
        <View style={styles.meta}>
          <Text variant="secondary" muted>
            {tr('webhooks.status')}
          </Text>
          <View style={[styles.pill, { backgroundColor: on ? t.okBg : t.fill }]}>
            <Text variant="caption" color={on ? t.ok : t.neutral} style={{ fontFamily: fonts.medium }}>
              {on ? tr('webhooks.enabled') : tr('webhooks.disabled')}
            </Text>
          </View>
        </View>
        <View style={styles.meta}>
          <Text variant="secondary" muted>
            {tr('webhooks.events')}
          </Text>
          <Text variant="secondary" style={{ fontFamily: fonts.mono }}>
            {item.events.length}
          </Text>
        </View>
        <View style={styles.events}>
          {item.events.map((e) => (
            <View key={e} style={[styles.event, { backgroundColor: t.fill }]}>
              <Text variant="caption" style={{ fontFamily: fonts.mono }}>
                {e}
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.meta}>
          <Text variant="secondary" muted>
            {tr('webhooks.created')}
          </Text>
          <Text variant="secondary" style={{ fontFamily: fonts.mono }}>
            {formatDay(parseApiDate(item.created_at))}
          </Text>
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: t.divider }]} />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/webhook/[id]', params: { id: item.id, endpoint: item.endpoint } })}
        style={styles.deliveries}>
        <Text variant="secondary">{tr('webhooks.deliveries')}</Text>
        <ChevronRight size={16} color={t.muted} strokeWidth={2} />
      </Pressable>

      <View style={[styles.divider, { backgroundColor: t.divider }]} />
      {managed ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/alerts')} style={styles.action}>
          <Text variant="secondary" muted>
            {tr('webhooks.managed')}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/new/webhook',
                params: { id: item.id, endpoint: item.endpoint, events: item.events.join(',') },
              })
            }
            style={styles.action}>
            <Text variant="secondary">{tr('webhooks.editEvents')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={confirmRotate} style={styles.action}>
            <Text variant="secondary">{tr('webhooks.rotate')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.action}>
            <Text variant="secondary" color={t.warn}>
              {tr('webhooks.delete')}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16 },
  action: { minHeight: 44, justifyContent: 'center' },
  deliveries: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  card: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  pill: { borderRadius: radius.chip, paddingHorizontal: 9, paddingVertical: 3 },
  divider: { height: StyleSheet.hairlineWidth },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  events: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  event: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
});
