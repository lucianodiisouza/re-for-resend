import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { Broadcast, BroadcastPatch } from '@/api/resend';
import { Chips } from '@/components/controls';
import { Choice, Field, Sheet, isEmail } from '@/components/form';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useBroadcast, useSegmentCounts, useSegments, useTopics } from '@/features/audience';
import {
  scheduleAt,
  textToHtml,
  useCreateBroadcast,
  useSendBroadcast,
  useSenderDomains,
  useUpdateBroadcast,
  type When,
} from '@/features/create';
import { formatDateTime, formatNumber } from '@/lib/format';
import { setPreview } from '@/lib/preview';
import { prefs } from '@/lib/storage';

const FROM_KEY = 'broadcast.from';
const NONE = 'none';
const WHEN: When[] = ['now', 'hour', 'tomorrow', 'monday'];
const MODES = ['text', 'html'] as const;
type Mode = (typeof MODES)[number];

// "Name <a@b.com>" or "a@b.com" into its parts.
function parseFrom(from: string | null | undefined) {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from ?? '');
  const address = (m ? m[2] : (from ?? '')).trim();
  const [local = '', domain] = address.split('@');
  return { name: m ? m[1].replace(/^"|"$/g, '') : '', local, domain };
}

// New broadcast, or with `id` the edit of a draft (prefilled, saved with PATCH).
export default function BroadcastForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const q = useBroadcast(id);
  if (id && !q.data) return null;
  return <Form draft={id ? q.data : undefined} />;
}

function Form({ draft: b }: { draft?: Broadcast }) {
  const { t: tr } = useTranslation();
  const domains = useSenderDomains();
  const segments = useSegments();
  const counts = useSegmentCounts();
  const topics = useTopics();
  const create = useCreateBroadcast();
  const update = useUpdateBroadcast();
  const sendNow = useSendBroadcast();
  const editing = !!b;

  // A draft whose HTML is not the app's own rendering of its text was made as HTML (here, in the
  // dashboard editor or by the API): edit the HTML so the layout survives.
  const madeAsHtml = !!b?.html && (!b.text || textToHtml(b.text) !== b.html);
  const from0 = parseFrom(b ? b.from : prefs.get(FROM_KEY));
  const reply0 = (Array.isArray(b?.reply_to) ? b.reply_to[0] : b?.reply_to) ?? '';

  const [name, setName] = useState(b?.name ?? '');
  const [local, setLocal] = useState(from0.local);
  const [pickedDomain, setDomain] = useState<string | undefined>(from0.domain);
  const [fromName, setFromName] = useState(from0.name);
  const [replyTo, setReplyTo] = useState(reply0);
  const [segment, setSegment] = useState<string | undefined>(b?.segment_id ?? undefined);
  const [topic, setTopic] = useState(b?.topic_id ?? NONE);
  const [subject, setSubject] = useState(b?.subject ?? '');
  const [initial] = useState(() => ({
    mode: (madeAsHtml ? 'html' : 'text') as Mode,
    body: madeAsHtml ? '' : (b?.text ?? ''),
    html: madeAsHtml ? (b?.html ?? '') : '',
  }));
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [body, setBody] = useState(initial.body);
  const [html, setHtml] = useState(initial.html);
  const [when, setWhen] = useState<When>('now');

  const domain =
    pickedDomain && domains.list.some((d) => d.name === pickedDomain) ? pickedDomain : domains.list[0]?.name;
  const address = local.trim() && domain ? `${local.trim()}@${domain}` : '';
  const badReply = replyTo.trim() && !isEmail(replyTo);
  const segId = segment ?? segments.data?.[0]?.id;
  const content = mode === 'html' ? html.trim() : body.trim();
  // A draft can be saved without a segment (old ones point at an audience); sending needs one.
  const canSave = isEmail(address) && !!subject.trim() && !!content && !badReply && (editing || !!segId);
  const ready = canSave && !!segId;
  const at = scheduleAt(when);
  const segName = segments.data?.find((s) => s.id === segId)?.name ?? '';
  const busy = create.isPending || update.isPending || sendNow.isPending;

  const fail = (e: unknown) => Alert.alert(tr('newBroadcast.error'), e instanceof Error ? e.message : undefined);

  const save = async (send: boolean) => {
    if (!segId && (!b || send)) return;
    const from = fromName.trim() ? `${fromName.trim()} <${address}>` : address;
    const parts = mode === 'html' ? { html } : { text: body.trim(), html: textToHtml(body) };
    if (!b) {
      create.mutate(
        {
          name: name.trim() || undefined,
          segment_id: segId!,
          topic_id: topic === NONE ? undefined : topic,
          from,
          reply_to: replyTo.trim() || undefined,
          subject: subject.trim(),
          ...parts,
          send,
          scheduled_at: send ? at : undefined,
        },
        {
          onSuccess: (r) => {
            prefs.set(FROM_KEY, address);
            router.replace({ pathname: '/broadcast/[id]', params: { id: r.id } });
          },
          onError: fail,
        },
      );
      return;
    }
    // Only what changed: re-sending an untouched field can fail (a draft whose audience is gone, or
    // html/text on a broadcast made in the dashboard editor, which the API refuses).
    const patch: BroadcastPatch = {};
    if (name.trim() !== (b.name ?? '')) patch.name = name.trim();
    if (segId && segId !== b.segment_id) patch.segment_id = segId;
    const topicId = topic === NONE ? null : topic;
    if (topicId !== (b.topic_id ?? null)) patch.topic_id = topicId;
    if (from !== b.from) patch.from = from;
    if (replyTo.trim() !== reply0) patch.reply_to = replyTo.trim() || null;
    if (subject.trim() !== (b.subject ?? '')) patch.subject = subject.trim();
    if (mode !== initial.mode || body !== initial.body || html !== initial.html) Object.assign(patch, parts);
    try {
      if (Object.keys(patch).length) await update.mutateAsync({ id: b.id, body: patch });
      if (send) await sendNow.mutateAsync({ id: b.id, at });
      router.back();
    } catch (e) {
      fail(e);
    }
  };

  // Sending reaches a whole segment and cannot be pulled back once it starts: confirm it.
  const confirmSend = () =>
    Alert.alert(
      at ? tr('newBroadcast.confirmSchedule') : tr('newBroadcast.confirmSend'),
      at
        ? tr('newBroadcast.confirmScheduleBody', { segment: segName, when: formatDateTime(Date.parse(at)) })
        : tr('newBroadcast.confirmSendBody', { segment: segName }),
      [
        { text: tr('form.cancel'), style: 'cancel' },
        { text: at ? tr('newBroadcast.schedule') : tr('newBroadcast.send'), onPress: () => save(true) },
      ],
    );

  return (
    <Sheet
      title={editing ? tr('newBroadcast.editTitle') : tr('newBroadcast.title')}
      action={editing ? tr('newBroadcast.save') : tr('newBroadcast.saveDraft')}
      canAct={canSave}
      busy={busy}
      onAction={() => save(false)}
      footer={
        <>
          <Chips
            value={when}
            onChange={setWhen}
            options={WHEN.map((w) => ({ value: w, label: tr(`compose.at.${w}`) }))}
          />
          <View style={{ flexDirection: 'row' }}>
            <Button
              label={at ? tr('newBroadcast.schedule') : tr('newBroadcast.send')}
              kind={ready ? 'primary' : 'secondary'}
              onPress={() => ready && !busy && confirmSend()}
            />
          </View>
        </>
      }>
      <Field label={tr('newBroadcast.name')} value={name} onChangeText={setName} placeholder={tr('compose.optional')} />
      <View style={{ gap: 10 }}>
        <Field
          label={tr('compose.from')}
          value={local}
          onChangeText={(s) => setLocal(s.replace(/@.*$/, ''))}
          placeholder={tr('common.ph.local')}
          autoCapitalize="none"
          autoCorrect={false}
          hint={address || undefined}
        />
        {domains.list.length > 1 && (
          <Chips
            value={domain ?? ''}
            onChange={setDomain}
            options={domains.list.map((d) => ({ value: d.name, label: `@${d.name}` }))}
          />
        )}
      </View>
      <Field
        label={tr('compose.fromName')}
        value={fromName}
        onChangeText={setFromName}
        placeholder={tr('compose.fromNamePlaceholder')}
      />
      <Field
        label={tr('compose.replyTo')}
        value={replyTo}
        onChangeText={setReplyTo}
        placeholder={tr('compose.optional')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={badReply ? tr('compose.invalidEmail', { email: replyTo }) : null}
      />
      {segments.data && segments.data.length === 0 ? (
        <Text muted>{tr('newBroadcast.noSegments')}</Text>
      ) : (
        <Choice
          label={tr('broadcasts.segment')}
          value={segId}
          onChange={setSegment}
          options={(segments.data ?? []).map((s) => {
            const n = counts.data?.by[s.id];
            return { value: s.id, label: s.name, sensitive: true, meta: n != null ? formatNumber(n) : undefined };
          })}
        />
      )}
      {!!topics.data?.length && (
        <Choice
          label={tr('broadcasts.topic')}
          value={topic}
          onChange={setTopic}
          options={[
            { value: NONE, label: tr('newBroadcast.noTopic') },
            ...topics.data.map((p) => ({ value: p.id, label: p.name, sensitive: true })),
          ]}
        />
      )}
      <Field label={tr('compose.subject')} value={subject} onChangeText={setSubject} />
      <Chips
        value={mode}
        onChange={setMode}
        options={MODES.map((m) => ({ value: m, label: tr(`compose.mode.${m}`) }))}
      />
      {mode === 'text' ? (
        <Field
          label={tr('compose.message')}
          value={body}
          onChangeText={setBody}
          multiline
          hint={tr('newBroadcast.bodyHint')}
        />
      ) : (
        <View style={{ gap: 8 }}>
          <Field
            label="HTML"
            value={html}
            onChangeText={setHtml}
            multiline
            mono
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            placeholder="<p>Olá {{{contact.first_name|}}}</p>"
            hint={tr('newBroadcast.htmlHint', {
              name: '{{{contact.first_name|}}}',
              unsub: '{{{RESEND_UNSUBSCRIBE_URL}}}',
              interpolation: { escapeValue: false },
            })}
            style={{ minHeight: 220 }}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!html.trim()}
            onPress={() => {
              setPreview(html, subject);
              router.push({ pathname: '/email/rendered', params: { id: 'draft', kind: 'draft' } });
            }}
            style={[styles.link, !html.trim() && { opacity: 0.4 }]}>
            <Text variant="bodyMedium">{tr('compose.preview')}</Text>
          </Pressable>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
