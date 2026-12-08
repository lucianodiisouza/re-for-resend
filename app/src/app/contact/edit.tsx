import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import type { ContactDetail, ContactProperty } from '@/api/resend';
import { Field, Sheet } from '@/components/form';
import { Text } from '@/components/text';
import { useContact, useContactProperties, useUpdateContact } from '@/features/audience';

const str = (v: unknown) => (v == null ? '' : String(v));

// Name and custom properties of one contact. Only what changed is sent; an emptied property is cleared.
export default function EditContact() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const contact = useContact(id);
  const defs = useContactProperties();
  if (!contact.data || defs.isPending) return null;
  return <Form contact={contact.data} defs={defs.data ?? []} />;
}

function Form({ contact: c, defs }: { contact: ContactDetail; defs: ContactProperty[] }) {
  const { t: tr } = useTranslation();
  const update = useUpdateContact();
  const [first, setFirst] = useState(c.first_name ?? '');
  const [last, setLast] = useState(c.last_name ?? '');
  // Every defined property, plus any value the contact has for a key no longer defined.
  const keys = [...new Set([...defs.map((d) => d.key), ...Object.keys(c.properties ?? {})])];
  const initial = Object.fromEntries(keys.map((k) => [k, str(c.properties?.[k]?.value)]));
  const [vals, setVals] = useState<Record<string, string>>(initial);
  const typeOf = (k: string) => defs.find((d) => d.key === k)?.type ?? c.properties?.[k]?.type ?? 'string';

  const bad = keys.find((k) => typeOf(k) === 'number' && vals[k].trim() !== '' && !Number.isFinite(Number(vals[k])));
  const changedProps = keys.filter((k) => vals[k].trim() !== initial[k].trim());
  const nameChanged = first.trim() !== (c.first_name ?? '') || last.trim() !== (c.last_name ?? '');
  const dirty = nameChanged || changedProps.length > 0;

  const submit = () => {
    const properties = Object.fromEntries(
      changedProps.map((k) => {
        const v = vals[k].trim();
        return [k, v === '' ? null : typeOf(k) === 'number' ? Number(v) : v];
      }),
    );
    update.mutate(
      {
        id: c.id,
        body: {
          ...(nameChanged && {
            first_name: first.trim() || null,
            last_name: last.trim() || null,
          }),
          ...(changedProps.length > 0 && { properties }),
        },
      },
      {
        onSuccess: () => router.back(),
        onError: (e) => Alert.alert(tr('contacts.updateError'), e.message),
      },
    );
  };

  return (
    <Sheet
      title={tr('contacts.editTitle')}
      action={tr('contacts.save')}
      canAct={dirty && !bad}
      busy={update.isPending}
      onAction={submit}>
      <Text variant="secondary" muted sensitive>
        {c.email}
      </Text>
      <Field
        label={tr('newContact.first')}
        value={first}
        onChangeText={setFirst}
        placeholder={tr('compose.optional')}
      />
      <Field label={tr('newContact.last')} value={last} onChangeText={setLast} placeholder={tr('compose.optional')} />
      {keys.map((k) => {
        const def = defs.find((d) => d.key === k);
        const num = typeOf(k) === 'number';
        return (
          <Field
            key={k}
            label={k}
            mono
            value={vals[k]}
            onChangeText={(v) => setVals((x) => ({ ...x, [k]: v }))}
            placeholder={def?.fallback_value != null ? String(def.fallback_value) : tr('compose.optional')}
            keyboardType={num ? 'numbers-and-punctuation' : 'default'}
            autoCapitalize="none"
            autoCorrect={false}
            hint={def ? undefined : tr('contacts.undefinedProperty')}
            error={k === bad ? tr('contacts.notNumber') : null}
          />
        );
      })}
      {keys.length === 0 && (
        <Text variant="caption" muted>
          {tr('contacts.noPropertiesDefined')}
        </Text>
      )}
    </Sheet>
  );
}
