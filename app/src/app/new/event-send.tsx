import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import type { EventFieldType } from '@/api/resend';
import { EventField, ValueInput, type ValueKind } from '@/components/flow-inputs';
import { Field, Sheet, isEmail } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useEvents, useSendEvent } from '@/features/automations';
import { valueOk } from '@/features/flow';
import { useTheme } from '@/theme/theme';

const KINDS: Record<EventFieldType, ValueKind[]> = {
  string: ['skip', 'text'],
  date: ['skip', 'text'],
  number: ['skip', 'number'],
  boolean: ['skip', 'bool'],
};

// Fires an event for one address so the automations it triggers run for real: the way to test a flow.
export default function SendEvent() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const params = useLocalSearchParams<{ event?: string }>();
  const events = useEvents();
  const send = useSendEvent();
  const [event, setEvent] = useState(params.event ?? '');
  const [email, setEmail] = useState('');
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [json, setJson] = useState('');
  const key = useRef<{ sig: string; key: string } | null>(null);

  const schema = events.items.find((e) => e.name === event.trim())?.schema ?? null;
  const fields = Object.entries(schema ?? {}) as [string, EventFieldType][];
  let parsed: Record<string, unknown> | undefined;
  let jsonBad = false;
  if (!schema && json.trim()) {
    try {
      const v = JSON.parse(json);
      if (v && typeof v === 'object' && !Array.isArray(v)) parsed = v;
      else jsonBad = true;
    } catch {
      jsonBad = true;
    }
  }
  const payload = schema
    ? Object.fromEntries(fields.filter(([k]) => values[k] !== undefined).map(([k]) => [k, values[k]]))
    : parsed;
  const valuesOk = fields.every(([k]) => values[k] === undefined || valueOk(values[k]));
  const ok = !!event.trim() && isEmail(email) && valuesOk && !jsonBad;

  const submit = () => {
    const body = {
      event: event.trim(),
      email: email.trim(),
      payload: payload && Object.keys(payload).length ? payload : undefined,
    };
    // Same event, address and payload after a network error: same key, so Resend can't start the runs twice.
    const sig = JSON.stringify(body);
    if (key.current?.sig !== sig) key.current = { sig, key: Crypto.randomUUID() };
    send.mutate(
      { ...body, key: key.current.key },
      {
        onSuccess: () => {
          toast(tr('events.sent', { event: body.event }));
          router.back();
        },
        onError: (e) => Alert.alert(tr('events.sendError'), e.message),
      },
    );
  };

  return (
    <Sheet
      title={tr('events.sendTitle')}
      action={tr('events.send')}
      canAct={ok}
      busy={send.isPending}
      onAction={submit}>
      <EventField label={tr('events.name')} value={event} onChange={setEvent} />
      <Field
        label={tr('events.email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        placeholder={tr('events.emailPlaceholder')}
        error={email.trim() && !isEmail(email) ? tr('events.badEmail') : null}
        hint={tr('events.emailHint')}
      />
      {schema ? (
        fields.map(([k, type]) => (
          <ValueInput
            key={`${event}-${k}`}
            label={`${k} · ${tr(`events.type.${type}`)}`}
            value={values[k]}
            onChange={(v) => setValues((x) => ({ ...x, [k]: v }))}
            kinds={KINDS[type] ?? ['skip', 'text']}
            paths={[]}
            labels={{ skip: tr('events.omit') }}
          />
        ))
      ) : (
        <Field
          label={tr('events.payload')}
          value={json}
          onChangeText={setJson}
          multiline
          mono
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder={'{\n  "plan": "pro"\n}'}
          error={jsonBad ? tr('events.badJson') : null}
          hint={tr('events.payloadHint')}
        />
      )}
      <View style={{ gap: 4 }}>
        <Text variant="secondary" color={t.warn}>
          {tr('events.realRuns')}
        </Text>
      </View>
    </Sheet>
  );
}
