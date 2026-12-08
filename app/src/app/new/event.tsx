import { router, useLocalSearchParams } from 'expo-router';
import { Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { EventFieldType } from '@/api/resend';
import { Chips } from '@/components/controls';
import { Field, Sheet } from '@/components/form';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useDeleteEvent, useEvents, useSaveEvent, type EventSchema } from '@/features/automations';
import { guard } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

const TYPES: EventFieldType[] = ['string', 'number', 'boolean', 'date'];
const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

type FieldRow = { id: number; key: string; type: EventFieldType };

// Creates an event or edits its payload schema. Resend fixes the name once created.
export default function EventSheet() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const params = useLocalSearchParams<{ name?: string }>();
  const editing = !!params.name;
  const events = useEvents();
  const existing = editing ? events.items.find((e) => e.name === params.name) : undefined;
  const save = useSaveEvent();
  const del = useDeleteEvent();

  const [name, setName] = useState(params.name ?? '');
  const [rows, setRows] = useState<FieldRow[]>(() =>
    Object.entries(existing?.schema ?? {}).map(([key, type], id) => ({ id, key, type: type as EventFieldType })),
  );

  const nameOk = !!name.trim() && !name.trim().startsWith('resend:');
  const keys = rows.map((r) => r.key.trim());
  const dup = (k: string) => keys.filter((x) => x === k).length > 1;
  const rowsOk = rows.every((r) => KEY.test(r.key.trim()) && !dup(r.key.trim()));
  const schema: EventSchema | null = rows.length ? Object.fromEntries(rows.map((r) => [r.key.trim(), r.type])) : null;
  const before = JSON.stringify(existing?.schema ?? null);
  const changed = !editing || JSON.stringify(schema) !== before;

  const fail = (e: Error) => Alert.alert(tr('events.error'), e.message);
  const submit = () =>
    save.mutate({ name: name.trim(), schema, created: !editing }, { onSuccess: () => router.back(), onError: fail });

  const set = (id: number, p: Partial<FieldRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const confirmDelete = () =>
    Alert.alert(tr('events.deleteTitle', { name: params.name }), tr('events.deleteBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('events.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          del.mutate(params.name!, { onSuccess: () => router.back(), onError: fail }),
      },
    ]);

  return (
    <Sheet
      title={editing ? tr('events.editTitle') : tr('events.newTitle')}
      action={editing ? tr('events.save') : tr('events.create')}
      canAct={nameOk && rowsOk && changed}
      busy={save.isPending}
      onAction={submit}
      footer={
        editing ? (
          <View style={styles.footer}>
            <Button
              label={tr('events.sendTest')}
              kind="secondary"
              onPress={() => router.push({ pathname: '/new/event-send', params: { event: params.name } })}
            />
            <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.link}>
              <Text color={t.warn}>{tr('events.delete')}</Text>
            </Pressable>
          </View>
        ) : undefined
      }>
      <Field
        label={tr('events.name')}
        value={name}
        onChangeText={setName}
        editable={!editing}
        style={editing ? { color: t.muted } : undefined}
        mono
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoFocus={!editing}
        placeholder="user.created"
        error={name.trim().startsWith('resend:') ? tr('events.reserved') : null}
        hint={editing ? tr('events.nameFixed') : tr('events.nameHint')}
      />

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('events.schema')}</Text>
        <Text variant="secondary" muted>
          {tr('events.schemaHint')}
        </Text>
        {rows.map((r, i) => {
          const k = r.key.trim();
          const err = !k ? null : !KEY.test(k) ? tr('events.badKey') : dup(k) ? tr('events.dupKey') : null;
          return (
            <View key={r.id} style={[styles.row, { borderColor: t.border, backgroundColor: t.surface }]}>
              <View style={styles.rowHead}>
                <Text variant="section">{tr('events.fieldN', { n: i + 1 })}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('events.removeField', { n: i + 1 })}
                  hitSlop={12}
                  onPress={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                  <Minus size={18} color={t.muted} strokeWidth={2} />
                </Pressable>
              </View>
              <Field
                label=""
                accessibilityLabel={tr('events.fieldName', { n: i + 1 })}
                value={r.key}
                onChangeText={(s) => set(r.id, { key: s })}
                mono
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                placeholder="plan"
                error={err}
              />
              <Chips
                value={r.type}
                onChange={(type) => set(r.id, { type })}
                options={TYPES.map((x) => ({ value: x, label: tr(`events.type.${x}`) }))}
              />
            </View>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setRows((rs) => [...rs, { id: Math.max(-1, ...rs.map((x) => x.id)) + 1, key: '', type: 'string' }])
          }
          style={styles.add}>
          <Plus size={16} color={t.text} strokeWidth={2} />
          <Text variant="bodyMedium">{tr('events.addField')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: radius.card, padding: 14, gap: 10 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
});
