import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { Choice, Field, Sheet } from '@/components/form';
import { Text } from '@/components/text';
import { useCreateDomain } from '@/features/create';
import { isRegisteredElsewhere, useClaimDomain } from '@/features/domains';

const REGIONS = ['us-east-1', 'eu-west-1', 'sa-east-1', 'ap-northeast-1'] as const;
type Region = (typeof REGIONS)[number];

const DOMAIN = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
// One DNS label: the Return-Path becomes <label>.<domain>.
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export default function NewDomain() {
  const { t: tr } = useTranslation();
  const create = useCreateDomain();
  const claim = useClaimDomain();
  const [name, setName] = useState('');
  const [region, setRegion] = useState<Region>('sa-east-1');
  const [returnPath, setReturnPath] = useState('');
  const rp = returnPath.trim().toLowerCase();
  const rpValid = !rp || LABEL.test(rp);
  // People paste URLs and addresses: keep only the host.
  const host = name
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^.*@/, '')
    .replace(/\/.*$/, '');
  const valid = DOMAIN.test(host) && rpValid;

  // Starting (or resuming, within 7 days) a claim leaves a placeholder domain on this team; its screen
  // shows the TXT record to add.
  const startClaim = () =>
    claim.mutate(
      { name: host, region },
      {
        onSuccess: (c) => router.replace({ pathname: '/domain/[id]', params: { id: c.domain_id } }),
        onError: (e) => Alert.alert(tr('domainMore.claim.error'), e.message),
      },
    );

  const submit = () =>
    create.mutate(
      { name: host, region, ...(rp && rp !== 'send' ? { custom_return_path: rp } : {}) },
      {
        onSuccess: (d) => router.replace({ pathname: '/domain/[id]', params: { id: d.id } }),
        onError: (e) =>
          isRegisteredElsewhere(e)
            ? Alert.alert(tr('domainMore.claim.offerTitle', { name: host }), tr('domainMore.claim.offerBody'), [
                { text: tr('domainMore.cancel'), style: 'cancel' },
                { text: tr('domainMore.claim.start'), onPress: startClaim },
              ])
            : Alert.alert(tr('newDomain.error'), e.message),
      },
    );

  return (
    <Sheet
      title={tr('newDomain.title')}
      action={tr('newDomain.add')}
      canAct={valid}
      busy={create.isPending || claim.isPending}
      onAction={submit}>
      <Field
        label={tr('newDomain.domain')}
        hint={tr('newDomain.domainHint')}
        error={name && !valid ? tr('newDomain.invalid') : null}
        value={name}
        onChangeText={setName}
        placeholder={tr('common.ph.domain')}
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
      <Field
        label={tr('newDomain.returnPath')}
        hint={tr('newDomain.returnPathHint', { host: `${rp || 'send'}.${DOMAIN.test(host) ? host : tr('common.ph.domain')}` })}
        error={rpValid ? null : tr('newDomain.returnPathInvalid')}
        value={returnPath}
        onChangeText={setReturnPath}
        placeholder="send"
        autoCapitalize="none"
        autoCorrect={false}
        mono
      />
      <Text variant="secondary" muted>
        {tr('newDomain.next')}
      </Text>
    </Sheet>
  );
}
