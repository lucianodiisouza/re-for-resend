import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Pill } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { ErrorScreen } from '@/components/error-screen';
import { Bone, Pulse, SkeletonRows } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { useDeleteContact } from '@/features/actions';
import { contactName, useContact, useContactSegments, useContactTopics, useSetUnsubscribed } from '@/features/audience';
import { parseApiDate } from '@/features/emails';
import { formatDay } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';
import { guard } from '@/lib/biometric';

export default function ContactScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useContact(id);
  const segments = useContactSegments(id);
  const topics = useContactTopics(id);
  const setUnsub = useSetUnsubscribed();
  const del = useDeleteContact();
  const c = q.data;

  if (!c) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        {q.isError ? (
          <ErrorScreen
            title={tr('contacts.loadError')}
            error={q.error}
            failedAt={q.errorUpdatedAt}
            onRetry={() => q.refetch()}
          />
        ) : (
          <ContactSkeleton />
        )}
      </View>
    );
  }

  const name = contactName(c);
  const props = Object.entries(c.properties ?? {}).filter(([, p]) => p?.value != null && p.value !== '');

  const confirmDelete = () =>
    Alert.alert(tr('contacts.deleteTitle', { email: c.email }), tr('contacts.deleteBody'), [
      { text: tr('contacts.cancel'), style: 'cancel' },
      {
        text: tr('contacts.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          del.mutate(c.id, {
            onSuccess: () => router.back(),
            onError: (e) => Alert.alert(tr('contacts.updateError'), e.message),
          }),
      },
    ]);

  const toggle = () => {
    const next = !c.unsubscribed;
    const run = () =>
      setUnsub.mutate({ id: c.id, unsubscribed: next }, { onError: () => Alert.alert(tr('contacts.updateError')) });
    if (!next) return run();
    // Unsubscribing stops every broadcast to this person: confirm it.
    Alert.alert(tr('contacts.unsubTitle', { email: c.email }), tr('contacts.unsubBody'), [
      { text: tr('contacts.cancel'), style: 'cancel' },
      {
        text: tr('contacts.unsubscribe'),
        style: 'destructive',
        onPress: async () => (await guard(tr('lock.confirm'))) && run(),
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <PullRefresh onRefresh={() => Promise.all([q.refetch(), segments.refetch(), topics.refetch()])} />
        }>
        <View style={styles.head}>
          <Avatar name={name || c.email} seed={c.email} size={56} />
          <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
            <Text variant="detailTitle" sensitive accessibilityRole="header" numberOfLines={2}>
              {name || c.email}
            </Text>
            {!!name && (
              <Text variant="secondary" sensitive muted selectable>
                {c.email}
              </Text>
            )}
            {c.unsubscribed ? (
              <Pill label={tr('contacts.unsubscribed')} fg={t.neutral} bg={t.fill} />
            ) : (
              <Pill label={tr('contacts.subscribed')} fg={t.ok} bg={t.okBg} />
            )}
          </View>
        </View>

        <Group title={tr('contacts.segments')}>
          {segments.isPending ? (
            <SkeletonRows />
          ) : !segments.data?.length ? (
            <Row label={tr('contacts.noSegments')} last />
          ) : (
            segments.data.map((s, n) => (
              <Row key={s.id} label={s.name} sensitive="label" last={n === segments.data.length - 1} />
            ))
          )}
        </Group>

        <Group title={tr('contacts.topics')}>
          {topics.isPending ? (
            <SkeletonRows />
          ) : !topics.data?.length ? (
            <Row label={tr('contacts.noTopics')} last />
          ) : (
            topics.data.map((p, n) => (
              <Row
                key={p.id}
                label={p.name}
                sensitive="label"
                meta={p.subscription === 'opt_in' ? tr('contacts.optIn') : tr('contacts.optOut')}
                metaColor={p.subscription === 'opt_in' ? t.ok : t.muted}
                last={n === topics.data.length - 1}
              />
            ))
          )}
        </Group>

        <Group title={tr('contacts.properties')}>
          {props.map(([k, p]) => (
            <Row key={k} label={k} meta={String(p.value)} mono={p.type === 'number'} sensitive="meta" />
          ))}
          <Row label={tr('contacts.created')} meta={formatDay(parseApiDate(c.created_at))} mono last />
        </Group>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            label={c.unsubscribed ? tr('contacts.resubscribe') : tr('contacts.unsubscribe')}
            kind="secondary"
            onPress={toggle}
          />
          <Button
            label={tr('contacts.sendEmail')}
            onPress={() => router.push({ pathname: '/new/email', params: { to: c.email } })}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={confirmDelete}
          style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text color={t.warn}>{tr('contacts.delete')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

// Same layout as the loaded contact: avatar and name, the three sections with their titles, the buttons.
function ContactSkeleton() {
  const { t: tr } = useTranslation();
  return (
    <View style={styles.body}>
      <Pulse style={styles.head}>
        <Bone w={56} h={56} r={28} />
        <View style={{ flex: 1, gap: 8 }}>
          <Bone w="70%" h={24} />
          <Bone w={84} h={22} r={radius.chip} />
        </View>
      </Pulse>
      {(['segments', 'topics', 'properties'] as const).map((k) => (
        <Group key={k} title={tr(`contacts.${k}`)}>
          <SkeletonRows />
        </Group>
      ))}
      <Pulse style={{ flexDirection: 'row', gap: 10 }}>
        <Bone w="auto" h={52} r={radius.button} style={{ flex: 1 }} />
        <Bone w="auto" h={52} r={radius.button} style={{ flex: 1 }} />
      </Pulse>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
