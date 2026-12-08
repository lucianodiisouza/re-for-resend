import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { Choice, Field, Sheet, isEmail } from '@/components/form';
import { useCreateContact } from '@/features/actions';
import { useSegments } from '@/features/audience';

const NONE = 'none';

export default function NewContact() {
  const { t: tr } = useTranslation();
  const params = useLocalSearchParams<{ segment?: string }>();
  const segments = useSegments();
  const create = useCreateContact();
  const [email, setEmail] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [segment, setSegment] = useState(params.segment ?? NONE);
  const valid = isEmail(email);

  const submit = () =>
    create.mutate(
      {
        email: email.trim().toLowerCase(),
        first_name: first.trim() || undefined,
        last_name: last.trim() || undefined,
        segments: segment === NONE ? undefined : [{ id: segment }],
      },
      {
        onSuccess: (r) => router.replace({ pathname: '/contact/[id]', params: { id: r.id } }),
        onError: (e) => Alert.alert(tr('newContact.error'), e.message),
      },
    );

  return (
    <Sheet
      title={tr('newContact.title')}
      action={tr('newContact.add')}
      canAct={valid}
      busy={create.isPending}
      onAction={submit}>
      <Field
        label={tr('newContact.email')}
        value={email}
        onChangeText={setEmail}
        placeholder={tr('common.ph.email')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoFocus
        error={email && !valid ? tr('compose.invalidEmail', { email }) : null}
      />
      <Field
        label={tr('newContact.first')}
        value={first}
        onChangeText={setFirst}
        placeholder={tr('compose.optional')}
      />
      <Field label={tr('newContact.last')} value={last} onChangeText={setLast} placeholder={tr('compose.optional')} />
      {!!segments.data?.length && (
        <Choice
          label={tr('broadcasts.segment')}
          value={segment}
          onChange={setSegment}
          options={[
            { value: NONE, label: tr('newContact.noSegment') },
            ...segments.data.map((s) => ({ value: s.id, label: s.name, sensitive: true })),
          ]}
        />
      )}
    </Sheet>
  );
}
