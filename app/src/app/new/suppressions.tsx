import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { Field, Sheet, isEmail } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useAddSuppressions } from '@/features/audience';
import { formatNumber } from '@/lib/format';

// Anything shaped like an address, from a list, a CSV column or "Name <a@b.com>" lines; names are skipped.
function parseAddresses(text: string) {
  const found = text.match(/[^\s,;<>"'()[\]]+@[^\s,;<>"'()[\]]+/g) ?? [];
  const valid = new Set<string>();
  const invalid = new Set<string>();
  for (const raw of found) {
    const a = raw.toLowerCase().replace(/[.:]+$/, '');
    (isEmail(a) ? valid : invalid).add(a);
  }
  return { valid: [...valid], invalid: [...invalid] };
}

// Suppress one address or a pasted list of them, in batches of 100.
export default function AddSuppressions() {
  const { t: tr } = useTranslation();
  const add = useAddSuppressions();
  const [text, setText] = useState('');
  const { valid, invalid } = useMemo(() => parseAddresses(text), [text]);

  const submit = () =>
    add.mutate(valid, {
      onSuccess: (r) => {
        if (r.failed.length)
          Alert.alert(
            tr('suppressions.partialTitle', { count: r.ok }),
            tr('suppressions.partialBody', { count: r.failed.length, error: r.error ?? '' }),
          );
        else toast(tr('suppressions.added', { count: r.ok }));
        router.back();
      },
      onError: (e) => Alert.alert(tr('suppressions.addError'), e.message),
    });

  return (
    <Sheet
      title={tr('suppressions.add')}
      action={
        valid.length > 1 ? tr('suppressions.addMany', { n: formatNumber(valid.length) }) : tr('suppressions.addAction')
      }
      canAct={valid.length > 0}
      busy={add.isPending}
      onAction={submit}>
      <Text variant="secondary" muted>
        {tr('suppressions.addBody')}
      </Text>
      <Field
        label={tr('suppressions.addresses')}
        value={text}
        onChangeText={setText}
        multiline
        mono
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        keyboardType="email-address"
        placeholder={'ana@empresa.com\nbruno@empresa.com'}
        hint={
          valid.length
            ? tr('suppressions.found', { count: valid.length, n: formatNumber(valid.length) })
            : tr('suppressions.addressesHint')
        }
        error={
          invalid.length
            ? tr('suppressions.invalid', { list: invalid.slice(0, 3).join(', '), count: invalid.length })
            : null
        }
        style={{ minHeight: 160 }}
      />
    </Sheet>
  );
}
