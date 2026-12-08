import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, View } from 'react-native';

import type { ContactProperty } from '@/api/resend';
import { Choice, Field, Sheet } from '@/components/form';
import { Text } from '@/components/text';
import { useContactProperties } from '@/features/audience';
import {
  PROPERTY_KEY,
  confirmDeleteProperty,
  useCreateContactProperty,
  useDeleteContactProperty,
  useUpdateContactProperty,
} from '@/features/contact-data';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

type Kind = ContactProperty['type'];

const isNum = (v: string) => v.trim() !== '' && Number.isFinite(Number(v.trim()));

// New contact property (key, type, fallback), or, with `id`, the fallback of an existing one: key and
// type cannot change after creation.
export default function ContactPropertySheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const list = useContactProperties();
  if (!id) return <Form />;
  const p = list.data?.find((x) => x.id === id);
  if (!p) return null;
  return <Form existing={p} />;
}

function Form({ existing }: { existing?: ContactProperty }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const create = useCreateContactProperty();
  const update = useUpdateContactProperty();
  const del = useDeleteContactProperty();
  const initialFallback = existing?.fallback_value != null ? String(existing.fallback_value) : '';
  const [key, setKey] = useState('');
  const [type, setType] = useState<Kind>(existing?.type ?? 'string');
  const [fallback, setFallback] = useState(initialFallback);

  const keyOk = !!existing || PROPERTY_KEY.test(key.trim());
  const fallbackBad = type === 'number' && fallback.trim() !== '' && !isNum(fallback);
  const dirty = existing ? fallback.trim() !== initialFallback.trim() : true;
  const value = fallback.trim() === '' ? null : type === 'number' ? Number(fallback.trim()) : fallback.trim();
  const failed = (title: string) => (e: Error) => Alert.alert(title, e.message);

  const submit = () => {
    if (existing)
      return update.mutate(
        { id: existing.id, fallback: value },
        { onSuccess: () => router.back(), onError: failed(tr('contactData.saveError')) },
      );
    create.mutate(
      { key: key.trim(), type, ...(value != null && { fallback_value: value }) },
      { onSuccess: () => router.back(), onError: failed(tr('contactData.createError')) },
    );
  };

  const remove = () =>
    existing &&
    confirmDeleteProperty(tr, existing.key, () =>
      del.mutate(existing.id, { onSuccess: () => router.back(), onError: failed(tr('contactData.deleteError')) }),
    );

  return (
    <Sheet
      title={existing ? existing.key : tr('contactData.newProperty')}
      action={existing ? tr('contactData.save') : tr('contactData.create')}
      canAct={keyOk && !fallbackBad && dirty}
      busy={create.isPending || update.isPending || del.isPending}
      onAction={submit}
      footer={
        existing && (
          <Pressable
            accessibilityRole="button"
            onPress={remove}
            style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.medium }} color={t.warn}>
              {tr('contactData.deleteProperty')}
            </Text>
          </Pressable>
        )
      }>
      {existing ? (
        <View style={{ gap: 6 }}>
          <Text variant="section">{tr('contactData.key')}</Text>
          <Text style={{ fontFamily: fonts.mono }} selectable>
            {existing.key}
          </Text>
          <Text variant="caption" muted>
            {tr('contactData.fixedNote', { type: tr(`contactData.type.${existing.type}`) })}
          </Text>
        </View>
      ) : (
        <>
          <Field
            label={tr('contactData.key')}
            value={key}
            onChangeText={setKey}
            placeholder="company_name"
            mono
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            maxLength={50}
            hint={tr('contactData.keyHint')}
            error={key.trim() && !keyOk ? tr('contactData.keyInvalid') : null}
          />
          <Choice<Kind>
            label={tr('contactData.typeLabel')}
            value={type}
            onChange={setType}
            options={[
              { value: 'string', label: tr('contactData.type.string') },
              { value: 'number', label: tr('contactData.type.number') },
            ]}
            hint={tr('contactData.typeHint')}
          />
        </>
      )}
      <Field
        label={tr('contactData.fallback')}
        value={fallback}
        onChangeText={setFallback}
        placeholder={tr('compose.optional')}
        mono
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={type === 'number' ? 'numbers-and-punctuation' : 'default'}
        hint={tr('contactData.fallbackHint')}
        error={fallbackBad ? tr('contacts.notNumber') : null}
      />
    </Sheet>
  );
}
