import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { Choice, Field, Sheet } from '@/components/form';
import { Text } from '@/components/text';
import { useCreateDomain } from '@/features/create';

const REGIONS = ['us-east-1', 'eu-west-1', 'sa-east-1', 'ap-northeast-1'] as const;
type Region = (typeof REGIONS)[number];

const DOMAIN = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export default function NewDomain() {
  const { t: tr } = useTranslation();
  const create = useCreateDomain();
  const [name, setName] = useState('');
  const [region, setRegion] = useState<Region>('sa-east-1');
  // People paste URLs and addresses: keep only the host.
  const host = name
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^.*@/, '')
    .replace(/\/.*$/, '');
  const valid = DOMAIN.test(host);

  const submit = () =>
    create.mutate(
      { name: host, region },
      {
        onSuccess: (d) => router.replace({ pathname: '/domain/[id]', params: { id: d.id } }),
        onError: (e) => Alert.alert(tr('newDomain.error'), e.message),
      },
    );

  return (
    <Sheet
      title={tr('newDomain.title')}
      action={tr('newDomain.add')}
      canAct={valid}
      busy={create.isPending}
      onAction={submit}>
      <Field
        label={tr('newDomain.domain')}
        hint={tr('newDomain.domainHint')}
        error={name && !valid ? tr('newDomain.invalid') : null}
        value={name}
        onChangeText={setName}
        placeholder="mail.empresa.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        autoFocus
        mono
      />
      <Choice
        label={tr('newDomain.region')}
        hint={tr('newDomain.regionHint')}
        value={region}
        onChange={setRegion}
        options={REGIONS.map((r) => ({ value: r, label: tr(`newDomain.regions.${r}`), meta: r }))}
      />
      <Text variant="secondary" muted>
        {tr('newDomain.next')}
      </Text>
    </Sheet>
  );
}
