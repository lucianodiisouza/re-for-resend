import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import { Chips } from '@/components/controls';
import { Choice, Field, Sheet, isEmail } from '@/components/form';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useSegmentCounts, useSegments, useTopics } from '@/features/audience';
import { scheduleAt, textToHtml, useCreateBroadcast, useSenderDomains, type When } from '@/features/create';
import { formatDateTime, formatNumber } from '@/lib/format';
import { prefs } from '@/lib/storage';

const FROM_KEY = 'broadcast.from';
const NONE = 'none';
const WHEN: When[] = ['now', 'hour', 'tomorrow', 'monday'];

export default function NewBroadcast() {
  const { t: tr } = useTranslation();
  const domains = useSenderDomains();
  const segments = useSegments();
  const counts = useSegmentCounts();
  const topics = useTopics();
  const create = useCreateBroadcast();

  const last = prefs.get(FROM_KEY) ?? '';
  const [name, setName] = useState('');
  const [local, setLocal] = useState(last.split('@')[0] ?? '');
  const [pickedDomain, setDomain] = useState<string | undefined>(last.split('@')[1]);
  const [fromName, setFromName] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [segment, setSegment] = useState<string>();
  const [topic, setTopic] = useState(NONE);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [when, setWhen] = useState<When>('now');

  const domain =
    pickedDomain && domains.list.some((d) => d.name === pickedDomain) ? pickedDomain : domains.list[0]?.name;
  const address = local.trim() && domain ? `${local.trim()}@${domain}` : '';
  const badReply = replyTo.trim() && !isEmail(replyTo);
  const segId = segment ?? segments.data?.[0]?.id;
  const ready = isEmail(address) && !!segId && subject.trim() && body.trim() && !badReply;
  const at = scheduleAt(when);
  const segName = segments.data?.find((s) => s.id === segId)?.name ?? '';

  const save = (send: boolean) => {
    if (!segId) return;
    const from = fromName.trim() ? `${fromName.trim()} <${address}>` : address;
    create.mutate(
      {
        name: name.trim() || undefined,
        segment_id: segId,
        topic_id: topic === NONE ? undefined : topic,
        from,
        reply_to: replyTo.trim() || undefined,
        subject: subject.trim(),
        text: body.trim(),
        html: textToHtml(body),
        send,
        scheduled_at: send ? at : undefined,
      },
      {
        onSuccess: (r) => {
          prefs.set(FROM_KEY, address);
          router.replace({ pathname: '/broadcast/[id]', params: { id: r.id } });
        },
        onError: (e) => Alert.alert(tr('newBroadcast.error'), e.message),
      },
    );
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
      title={tr('newBroadcast.title')}
      action={tr('newBroadcast.saveDraft')}
      canAct={!!ready}
      busy={create.isPending}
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
              onPress={() => ready && !create.isPending && confirmSend()}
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
          placeholder="oi"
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
      <Field
        label={tr('compose.message')}
        value={body}
        onChangeText={setBody}
        multiline
        hint={tr('newBroadcast.bodyHint')}
      />
    </Sheet>
  );
}
