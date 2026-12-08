import { router } from 'expo-router';
import { FileText } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { ColumnMap } from '@/api/resend';
import { Chips } from '@/components/controls';
import { Choice, Sheet } from '@/components/form';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useContactProperties, useSegments, useTopics } from '@/features/audience';
import {
  MAX_CONVERT_BYTES,
  MAX_IMPORT_BYTES,
  guessColumn,
  pickCsv,
  uploadableCsv,
  useCreateContactImport,
  type PickedCsv,
} from '@/features/contact-data';
import { formatBytes, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const NONE = 'none';
type Sub = typeof NONE | 'opt_in' | 'opt_out';
type Field = 'email' | 'first_name' | 'last_name' | 'unsubscribed';

const GUESS: Record<Field, string[]> = {
  email: ['email', 'e-mail', 'email address', 'endereco', 'endereço'],
  first_name: ['first name', 'firstname', 'first_name', 'name', 'nome'],
  last_name: ['last name', 'lastname', 'last_name', 'surname', 'sobrenome'],
  unsubscribed: ['unsubscribed', 'descadastrado'],
};

// New contact import: pick a CSV in Files, say which column is which field, then Resend imports it in
// the background. Columns are chosen by their header names; unmatched ones are left out.
export default function NewContactImport() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const segments = useSegments();
  const topics = useTopics();
  const props = useContactProperties();
  const create = useCreateContactImport();
  const [csv, setCsv] = useState<PickedCsv | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<'upsert' | 'skip'>('upsert');
  const [segment, setSegment] = useState(NONE);
  const [subs, setSubs] = useState<Record<string, Sub>>({});
  const [converting, setConverting] = useState(false);

  const pick = async () => {
    try {
      const f = await pickCsv();
      if (!f) return;
      setCsv(f);
      // Pre-select the columns whose names match a field or a property key.
      // Chips hold the column's position, not its name, so header names never reach analytics.
      const ref = (c?: string) => (c ? `c${f.columns.indexOf(c)}` : NONE);
      const next: Record<string, string> = {};
      for (const k of Object.keys(GUESS) as Field[]) next[k] = ref(guessColumn(f.columns, GUESS[k]));
      for (const p of props.data ?? []) next[`p:${p.key}`] = ref(guessColumn(f.columns, [p.key]));
      setMap(next);
    } catch (e) {
      Alert.alert(tr('contactData.readError'), e instanceof Error ? e.message : undefined);
    }
  };

  const tooBig = !!csv && csv.size > MAX_IMPORT_BYTES;
  const converts = !!csv && csv.delimiter !== ',';
  const sep = csv?.delimiter === '\t' ? tr('contactData.sep.tab') : tr('contactData.sep.semicolon');
  const tooBigToConvert = converts && !tooBig && csv.size > MAX_CONVERT_BYTES;
  const noHeader = !!csv && csv.columns.length === 0;
  const col = (k: string) => (map[k]?.startsWith('c') ? csv?.columns[Number(map[k].slice(1))] : undefined);
  const canAct = !!csv && !tooBig && !tooBigToConvert && !noHeader && !!col('email');

  const submit = async () => {
    if (!csv || !col('email')) return;
    const properties: NonNullable<ColumnMap['properties']> = {};
    for (const p of props.data ?? []) {
      const c = col(`p:${p.key}`);
      if (c) properties[p.key] = { column: c, type: p.type };
    }
    const columnMap: ColumnMap = {
      email: col('email')!,
      ...(col('first_name') && { first_name: col('first_name') }),
      ...(col('last_name') && { last_name: col('last_name') }),
      ...(col('unsubscribed') && { unsubscribed: col('unsubscribed') }),
      ...(Object.keys(properties).length > 0 && { properties }),
    };
    let file;
    try {
      setConverting(converts);
      file = await uploadableCsv(csv);
    } catch (e) {
      return Alert.alert(tr('contactData.readError'), e instanceof Error ? e.message : undefined);
    } finally {
      setConverting(false);
    }
    const chosen = Object.entries(subs).filter((x): x is [string, 'opt_in' | 'opt_out'] => x[1] !== NONE);
    create.mutate(
      {
        file,
        columnMap,
        onConflict: conflict,
        segments: segment === NONE ? undefined : [{ id: segment }],
        topics: chosen.length ? chosen.map(([id, subscription]) => ({ id, subscription })) : undefined,
      },
      {
        onSuccess: (r) => router.replace({ pathname: '/contact-import/[id]', params: { id: r.id } }),
        onError: (e) => Alert.alert(tr('contactData.importError'), e.message),
      },
    );
  };

  const columnChips = (k: string, label: string, required?: boolean) => (
    <View key={k} style={{ gap: 8 }}>
      <Text variant="section" style={k.startsWith('p:') ? { fontFamily: fonts.mono } : undefined}>
        {label}
      </Text>
      <Chips
        value={map[k] ?? NONE}
        onChange={(v) => setMap((m) => ({ ...m, [k]: v }))}
        options={[
          ...(required ? [] : [{ value: NONE, label: tr('contactData.noColumn') }]),
          ...(csv?.columns ?? []).map((c, i) => ({ value: `c${i}`, label: c, sensitive: true })),
        ]}
      />
    </View>
  );

  return (
    <Sheet
      title={tr('contactData.newImport')}
      action={tr('contactData.startImport')}
      canAct={canAct}
      busy={create.isPending || converting}
      onAction={() => void submit()}>
      {!csv ? (
        <View style={{ gap: 12 }}>
          <Text variant="secondary" muted style={{ lineHeight: 19 }}>
            {tr('contactData.pickHint')}
          </Text>
          <Button label={tr('contactData.pickFile')} onPress={pick} />
        </View>
      ) : (
        <>
          <View style={[styles.file, { backgroundColor: t.surface, borderColor: t.border }]}>
            <FileText size={20} color={t.text} strokeWidth={2} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={1} sensitive>
                {csv.name}
              </Text>
              <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                {[
                  formatBytes(csv.size),
                  tr('contactData.columns', { count: csv.columns.length, n: formatNumber(csv.columns.length) }),
                ].join(' · ')}
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={pick} hitSlop={8} style={styles.change}>
              <Text variant="secondary" style={{ fontFamily: fonts.medium }}>
                {tr('contactData.changeFile')}
              </Text>
            </Pressable>
          </View>
          {tooBig && (
            <Text variant="secondary" color={t.warn}>
              {tr('contactData.tooBig', { size: formatBytes(csv.size) })}
            </Text>
          )}
          {tooBigToConvert && (
            <Text variant="secondary" color={t.warn}>
              {tr('contactData.tooBigToConvert', { sep, size: formatBytes(csv.size) })}
            </Text>
          )}
          {converts && !tooBigToConvert && !tooBig && !noHeader && (
            <Text variant="secondary" muted style={{ lineHeight: 19 }}>
              {tr('contactData.converted', { sep })}
            </Text>
          )}
          {noHeader && (
            <Text variant="secondary" color={t.warn}>
              {tr('contactData.noHeader')}
            </Text>
          )}
          {!tooBig && !tooBigToConvert && !noHeader && (
            <>
              {columnChips('email', tr('contactData.field.email'), true)}
              {!col('email') && (
                <Text variant="caption" color={t.warn}>
                  {tr('contactData.emailRequired')}
                </Text>
              )}
              {columnChips('first_name', tr('contactData.field.first_name'))}
              {columnChips('last_name', tr('contactData.field.last_name'))}
              {columnChips('unsubscribed', tr('contactData.field.unsubscribed'))}
              {(props.data ?? []).map((p) => columnChips(`p:${p.key}`, p.key))}
              <Choice<'upsert' | 'skip'>
                label={tr('contactData.existing')}
                value={conflict}
                onChange={setConflict}
                options={[
                  { value: 'upsert', label: tr('contactData.upsert') },
                  { value: 'skip', label: tr('contactData.skip') },
                ]}
              />
              {!!segments.data?.length && (
                <Choice
                  label={tr('contactData.addToSegment')}
                  value={segment}
                  onChange={setSegment}
                  options={[
                    { value: NONE, label: tr('newContact.noSegment') },
                    ...segments.data.map((s) => ({ value: s.id, label: s.name, sensitive: true })),
                  ]}
                />
              )}
              {!!topics.data?.length && (
                <View style={{ gap: 12 }}>
                  <Text variant="section">{tr('contactData.topics')}</Text>
                  {topics.data.map((p) => (
                    <View key={p.id} style={{ gap: 8 }}>
                      <Text sensitive>{p.name}</Text>
                      <Chips<Sub>
                        value={subs[p.id] ?? NONE}
                        onChange={(v) => setSubs((x) => ({ ...x, [p.id]: v }))}
                        options={[
                          { value: NONE, label: tr('contactData.topicKeep') },
                          { value: 'opt_in', label: tr('contactData.topicIn') },
                          { value: 'opt_out', label: tr('contactData.topicOut') },
                        ]}
                      />
                    </View>
                  ))}
                </View>
              )}
              <Text variant="caption" muted style={{ lineHeight: 17 }}>
                {tr('contactData.importNote')}
              </Text>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  change: { minHeight: 44, justifyContent: 'center' },
});
