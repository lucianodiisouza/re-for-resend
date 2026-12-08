import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Copy } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Field, Sheet } from '@/components/form';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useSetWebhookEvents } from '@/features/actions';
import { useCreateWebhook } from '@/features/create';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { track } from '@/lib/analytics';

// Every event type the API takes (https://resend.com/docs/webhooks/event-types), grouped like the dashboard.
const GROUPS = [
  {
    key: 'email',
    events: [
      'email.sent',
      'email.scheduled',
      'email.delivered',
      'email.delivery_delayed',
      'email.bounced',
      'email.complained',
      'email.opened',
      'email.clicked',
      'email.failed',
      'email.suppressed',
      'email.received',
    ],
  },
  { key: 'domain', events: ['domain.created', 'domain.updated', 'domain.deleted'] },
  {
    key: 'contact',
    events: ['contact.created', 'contact.updated', 'contact.deleted', 'contact.topics.updated'],
  },
  { key: 'suppression', events: ['suppression.added', 'suppression.removed'] },
  { key: 'topic', events: ['topic.created', 'topic.updated', 'topic.deleted'] },
  {
    key: 'inbox',
    events: [
      'inbox.email.received',
      'inbox.email.sent',
      'inbox.thread.created',
      'inbox.thread.folder.updated',
      'inbox.thread.assigned',
      'inbox.thread.unassigned',
      'inbox.thread.labels.updated',
      'inbox.draft.created',
      'inbox.draft.updated',
      'inbox.draft.sent',
      'inbox.draft.deleted',
      'inbox.created',
      'inbox.updated',
      'inbox.deleted',
    ],
  },
] as const;

// What usually needs a reaction: delivery problems, domain changes and new inbox mail.
const DEFAULT = [
  'email.delivered',
  'email.delivery_delayed',
  'email.bounced',
  'email.complained',
  'email.failed',
  'domain.updated',
  'domain.deleted',
  'inbox.email.received',
];

export default function NewWebhook() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  // With `id`, the same sheet edits an existing webhook: its endpoint and events (the secret stays).
  const params = useLocalSearchParams<{ id?: string; endpoint?: string; events?: string }>();
  const editing = !!params.id;
  const create = useCreateWebhook();
  const update = useSetWebhookEvents();
  const [url, setUrl] = useState(params.endpoint ?? '');
  const [sel, setSel] = useState<string[]>(params.events ? params.events.split(',') : DEFAULT);
  const [secret, setSecret] = useState<string>();
  const valid = /^https:\/\/[^\s/]+\.[^\s]+$/i.test(url.trim());

  const toggle = (e: string) => setSel((s) => (s.includes(e) ? s.filter((x) => x !== e) : [...s, e]));

  const submit = () =>
    editing
      ? update.mutate(
          {
            id: params.id!,
            events: sel,
            endpoint: url.trim() !== params.endpoint ? url.trim() : undefined,
          },
          { onSuccess: () => router.back(), onError: (e) => Alert.alert(tr('newHook.error'), e.message) },
        )
      : create.mutate(
          { endpoint: url.trim(), events: sel },
          {
            onSuccess: (r) => setSecret(r.signing_secret),
            onError: (e) => Alert.alert(tr('newHook.error'), e.message),
          },
        );

  if (secret) return <Created secret={secret} />;

  return (
    <Sheet
      title={editing ? tr('newHook.editTitle') : tr('newHook.title')}
      action={editing ? tr('keys.save') : tr('newHook.create')}
      canAct={valid && sel.length > 0}
      busy={create.isPending || update.isPending}
      onAction={submit}>
      <Field
        label={tr('newHook.url')}
        error={url && !valid ? tr('newHook.invalid') : null}
        value={url}
        onChangeText={setUrl}
        placeholder="https://api.empresa.com/webhooks/resend"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        autoFocus={!editing}
        mono
      />
      <View style={{ gap: 6 }}>
        <View style={styles.between}>
          <Text variant="section">{tr('newHook.events')}</Text>
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {tr('newHook.selected', { count: sel.length })}
          </Text>
        </View>
        {GROUPS.map((g) => {
          const all = g.events.every((e) => sel.includes(e));
          return (
            <View key={g.key} style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.between}>
                <Text variant="bodyMedium">{tr(`newHook.group.${g.key}`)}</Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() =>
                    setSel((s) =>
                      all
                        ? s.filter((x) => !(g.events as readonly string[]).includes(x))
                        : [...new Set([...s, ...g.events])],
                    )
                  }>
                  <Text variant="secondary" muted>
                    {all ? tr('newHook.none') : tr('newHook.all')}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.events}>
                {g.events.map((e) => {
                  const on = sel.includes(e);
                  return (
                    <Pressable
                      key={e}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      onPress={() => toggle(e)}
                      style={[
                        styles.event,
                        { backgroundColor: on ? t.selBg : t.bg, borderColor: on ? t.selBg : t.border },
                      ]}>
                      <Text style={{ fontFamily: fonts.mono, fontSize: 12 }} color={on ? t.selFg : t.text}>
                        {e.slice(e.indexOf('.') + 1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>
      {!editing && (
        <Text variant="secondary" muted>
          {tr('newHook.secretNote')}
        </Text>
      )}
    </Sheet>
  );
}

function Created({ secret }: { secret: string }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <Sheet
      title={tr('newHook.createdTitle')}
      footer={
        <View style={{ flexDirection: 'row' }}>
          <Button label={tr('newHook.done')} onPress={() => router.back()} />
        </View>
      }>
      <Text muted>{tr('newHook.secretCopy')}</Text>
      <View style={[styles.secret, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Text sensitive selectable style={{ fontFamily: fonts.mono, fontSize: 14, lineHeight: 21 }}>
          {secret}
        </Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            track('copied', { what: 'webhook_secret' });
            await Clipboard.setStringAsync(secret);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          style={[styles.copy, { backgroundColor: t.surface, borderColor: t.border }]}>
          {copied ? (
            <Check size={18} color={t.text} strokeWidth={2} />
          ) : (
            <Copy size={18} color={t.text} strokeWidth={2} />
          )}
          <Text style={{ fontFamily: fonts.medium }}>{copied ? tr('newKey.copied') : tr('newKey.copy')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: { borderWidth: 1, borderRadius: radius.card, padding: 14, gap: 12, marginTop: 4 },
  events: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  event: { borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  secret: { borderWidth: 1, borderRadius: radius.card, padding: 16 },
  copy: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.button,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
