import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import type { SendEmailBody, Template } from '@/api/resend';
import { activeTeam } from '@/auth/tokens';
import { Chips } from '@/components/controls';
import { Field, Sheet, isEmail, splitEmails } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useTemplate } from '@/features/audience';
import { useSendEmail, useSenderDomains } from '@/features/create';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/theme';

// The last sender used, per team: another team's address would not be one of its domains.
const fromKey = () => `compose.from.${activeTeam()}`;

// "Acme <oi@acme.com>" → { name: 'Acme', address: 'oi@acme.com' }.
function splitFrom(s: string | null | undefined) {
  const m = /^\s*(.*?)\s*<\s*([^>]+?)\s*>\s*$/.exec(s ?? '');
  return m ? { name: m[1].replace(/^"|"$/g, ''), address: m[2] } : { name: '', address: (s ?? '').trim() };
}

// Sends one email with a published template to an address of choice, to see it in a real inbox.
export default function TemplateTest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useTemplate(id);
  if (!q.data) return null;
  return <Form template={q.data} />;
}

function Form({ template: x }: { template: Template }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const domains = useSenderDomains();
  const send = useSendEmail();
  // The template's own sender comes first, then the last one used in compose.
  const own = splitFrom(x.from);
  const start = own.address.includes('@') ? own.address : (prefs.get(fromKey()) ?? '');
  const [fromName, setFromName] = useState(own.name);
  const [local, setLocal] = useState(start.split('@')[0] ?? '');
  const [pickedDomain, setDomain] = useState<string | undefined>(start.split('@')[1]);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [vals, setVals] = useState<Record<string, string>>({});
  // Same rule as compose: one idempotency key per distinct email, so a retry never sends twice.
  const key = useRef<{ sig: string; key: string } | null>(null);

  const vars = x.variables ?? [];
  const domain =
    pickedDomain && domains.list.some((d) => d.name === pickedDomain) ? pickedDomain : domains.list[0]?.name;
  const address = local.trim() && domain ? `${local.trim()}@${domain}` : '';
  const recipients = splitEmails(to);
  const badTo = recipients.find((r) => !isEmail(r));
  const published = x.status === 'published';
  const missing = vars.find((v) => v.fallback_value == null && !vals[v.key]?.trim());
  const badNumber = vars.find(
    (v) => v.type === 'number' && vals[v.key]?.trim() && !Number.isFinite(Number(vals[v.key])),
  );
  const ready =
    published &&
    isEmail(address) &&
    recipients.length > 0 &&
    recipients.length <= 50 &&
    !badTo &&
    !missing &&
    !badNumber &&
    !!(subject.trim() || x.subject);

  const submit = () => {
    const variables = Object.fromEntries(
      vars
        .filter((v) => vals[v.key]?.trim())
        .map((v) => [v.key, v.type === 'number' ? Number(vals[v.key]) : vals[v.key].trim()]),
    );
    const body: SendEmailBody = {
      from: fromName.trim() ? `${fromName.trim()} <${address}>` : address,
      to: recipients,
      subject: subject.trim() || undefined,
      template: { id: x.id, variables: Object.keys(variables).length ? variables : undefined },
    };
    const sig = JSON.stringify(body);
    if (key.current?.sig !== sig) key.current = { sig, key: Crypto.randomUUID() };
    send.mutate(
      { body, key: key.current.key },
      {
        onSuccess: (r) => {
          key.current = null;
          router.back();
          toast(tr('tplTest.sent'), { mono: r.id, sensitive: true });
        },
        onError: (e) => Alert.alert(tr('tplTest.error'), e.message),
      },
    );
  };

  return (
    <Sheet
      title={tr('tplTest.title')}
      action={tr('tplTest.send')}
      canAct={ready}
      busy={send.isPending}
      onAction={submit}>
      <Text variant="secondary" sensitive muted>
        {x.name}
      </Text>
      {!published ? (
        <Text variant="secondary" color={t.warn}>
          {tr('tplTest.notPublished')}
        </Text>
      ) : (
        x.has_unpublished_versions && (
          <Text variant="secondary" muted>
            {tr('tplTest.usesPublished')}
          </Text>
        )
      )}
      {domains.list.length === 0 && !domains.isPending ? (
        <Text muted>{tr('compose.noDomain')}</Text>
      ) : (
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
              options={domains.list.map((d) => ({ value: d.name, label: `@${d.name}`, sensitive: true }))}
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
        placeholder={tr('events.emailPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoFocus
        error={badTo ? tr('compose.invalidEmail', { email: badTo }) : null}
      />
      <Field
        label={tr('compose.subject')}
        value={subject}
        onChangeText={setSubject}
        placeholder={x.subject ?? undefined}
        hint={x.subject ? tr('compose.templateSubject') : undefined}
      />
      {vars.length > 0 && (
        <View style={{ gap: 16 }}>
          <Text variant="section">{tr('tplTest.variables')}</Text>
          {vars.map((v) => (
            <Field
              key={v.key}
              label={v.key}
              value={vals[v.key] ?? ''}
              onChangeText={(s) => setVals((o) => ({ ...o, [v.key]: s }))}
              placeholder={v.fallback_value != null ? String(v.fallback_value) : tr('compose.required')}
              keyboardType={v.type === 'number' ? 'numbers-and-punctuation' : 'default'}
              autoCorrect={false}
              error={badNumber?.key === v.key ? tr('tplEdit.fallbackNumber') : null}
            />
          ))}
        </View>
      )}
    </Sheet>
  );
}
