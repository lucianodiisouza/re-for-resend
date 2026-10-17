import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import { useAuth } from '@/auth/auth';
import { Chips } from '@/components/controls';
import { Field, Sheet, isEmail, splitEmails } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { scheduleAt, textToHtml, useSendEmail, useSenderDomains, type When } from '@/features/create';
import { formatDateTime } from '@/lib/format';
import { prefs } from '@/lib/storage';

const FROM_KEY = 'compose.from';
const WHEN: When[] = ['now', 'hour', 'tomorrow', 'monday'];

export default function Compose() {
  const { t: tr } = useTranslation();
  const params = useLocalSearchParams<{ to?: string; subject?: string }>();
  const { limited } = useAuth();
  const domains = useSenderDomains();
  const send = useSendEmail();
  // The last sender used is remembered: most people send from one address.
  const last = prefs.get(FROM_KEY) ?? '';
  const [local, setLocal] = useState(last.split('@')[0] ?? '');
  const [pickedDomain, setDomain] = useState<string | undefined>(last.split('@')[1]);
  const [fromName, setFromName] = useState('');
  const [to, setTo] = useState(params.to ?? '');
  const [replyTo, setReplyTo] = useState('');
  const [subject, setSubject] = useState(params.subject ?? '');
  const [body, setBody] = useState('');
  const [when, setWhen] = useState<When>('now');

  // Without full access the domain list is forbidden, so the sender is typed whole.
  const freeFrom = domains.isError;
  const [typed, setTyped] = useState(last);
  const domain =
    pickedDomain && domains.list.some((d) => d.name === pickedDomain) ? pickedDomain : domains.list[0]?.name;
  const address = freeFrom ? typed.trim() : local.trim() && domain ? `${local.trim()}@${domain}` : '';
  const recipients = splitEmails(to);
  const badTo = recipients.find((r) => !isEmail(r));
  const badReply = replyTo.trim() && !isEmail(replyTo) ? replyTo : null;
  const ready = isEmail(address) && recipients.length > 0 && !badTo && !badReply && subject.trim() && body.trim();
  const at = scheduleAt(when);

  const submit = () => {
    const from = fromName.trim() ? `${fromName.trim()} <${address}>` : address;
    send.mutate(
      {
        from,
        to: recipients,
        subject: subject.trim(),
        text: body.trim(),
        html: textToHtml(body),
        reply_to: replyTo.trim() ? [replyTo.trim()] : undefined,
        scheduled_at: at,
      },
      {
        onSuccess: (r) => {
          prefs.set(FROM_KEY, address);
          // Reading the email back needs full access; with sending only, the id is all there is.
          if (limited) {
            router.back();
            toast(tr('limited.sent'), { mono: r.id });
          } else router.replace({ pathname: '/email/[id]', params: { id: r.id } });
        },
        onError: (e) => Alert.alert(tr('compose.error'), e.message),
      },
    );
  };

  return (
    <Sheet
      title={tr('compose.title')}
      action={when === 'now' ? tr('compose.send') : tr('compose.schedule')}
      canAct={!!ready}
      busy={send.isPending}
      onAction={submit}>
      {freeFrom ? (
        <Field
          label={tr('compose.from')}
          value={typed}
          onChangeText={setTyped}
          placeholder="oi@seudominio.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          error={typed.trim() && !isEmail(typed) ? tr('compose.invalidEmail', { email: typed.trim() }) : null}
        />
      ) : domains.list.length === 0 && !domains.isPending ? (
        <Text muted>{tr('compose.noDomain')}</Text>
      ) : (
        <View style={{ gap: 10 }}>
          <Field
            label={tr('compose.from')}
            value={local}
            onChangeText={(s) => setLocal(s.replace(/@.*$/, ''))}
            placeholder="oi"
            autoCapitalize="none"
            autoCorrect={false}
            hint={address ? address : undefined}
          />
          {domains.list.length > 1 && (
            <Chips
              value={domain ?? ''}
              onChange={setDomain}
              options={domains.list.map((d) => ({ value: d.name, label: `@${d.name}` }))}
            />
          )}
        </View>
      )}
      <Field
        label={tr('compose.fromName')}
        value={fromName}
        onChangeText={setFromName}
        placeholder={tr('compose.fromNamePlaceholder')}
      />
      <Field
        label={tr('compose.to')}
        value={to}
        onChangeText={setTo}
        placeholder="ana@empresa.com, joao@empresa.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={badTo ? tr('compose.invalidEmail', { email: badTo }) : null}
        hint={recipients.length > 1 ? tr('compose.recipients', { count: recipients.length }) : undefined}
      />
      <Field
        label={tr('compose.replyTo')}
        value={replyTo}
        onChangeText={setReplyTo}
        placeholder={tr('compose.optional')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={badReply ? tr('compose.invalidEmail', { email: badReply }) : null}
      />
      <Field label={tr('compose.subject')} value={subject} onChangeText={setSubject} />
      <Field label={tr('compose.message')} value={body} onChangeText={setBody} multiline />
      <View style={{ gap: 8 }}>
        <Text variant="section">{tr('compose.when')}</Text>
        <Chips
          value={when}
          onChange={setWhen}
          options={WHEN.map((w) => ({ value: w, label: tr(`compose.at.${w}`) }))}
        />
        {at && (
          <Text variant="caption" muted>
            {tr('compose.scheduledFor', { when: formatDateTime(Date.parse(at)) })}
          </Text>
        )}
      </View>
    </Sheet>
  );
}
