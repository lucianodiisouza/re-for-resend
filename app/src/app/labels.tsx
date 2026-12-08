import { useLocalSearchParams } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import type { Label } from '@/api/inboxes';
import { LabelPill } from '@/components/avatar';
import { divider } from '@/components/controls';
import { LabelEditor, nextTone } from '@/components/label-editor';
import { AddButton, TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useCreateLabel, useDeleteLabel, useInboxes, useLabels, useUpdateLabel } from '@/features/inbox';
import { guard } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

// Labels of one inbox (?inbox=): create, rename, recolor and delete. Opened from the inbox switcher
// and from a thread's label sheet.
export default function Labels() {
  const { inbox: inboxId } = useLocalSearchParams<{ inbox: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const inbox = useInboxes().data?.find((i) => i.id === inboxId);
  const labels = useLabels(inboxId);
  const create = useCreateLabel(inboxId);
  const update = useUpdateLabel(inboxId);
  const del = useDeleteLabel(inboxId);
  // undefined: closed · null: creating · a label: editing it.
  const [editing, setEditing] = useState<Label | null | undefined>(undefined);
  const list = labels.data ?? [];
  const close = () => setEditing(undefined);

  const failed = (title: string) => (e: Error) =>
    Alert.alert(title, e instanceof ApiError && e.status === 422 ? tr('inboxTools.duplicate') : e.message);

  const submit = ({ name, color }: { name: string; color: string }) => {
    if (!editing) {
      create.mutate({ name, color }, { onSuccess: close, onError: failed(tr('inboxTools.createError')) });
      return;
    }
    const tone = (c: string) => c.toUpperCase();
    update.mutate(
      {
        labelId: editing.id,
        name: name !== editing.name ? name : undefined,
        color: tone(color) !== tone(editing.color) ? color : undefined,
      },
      {
        onSuccess: () => {
          close();
          toast(tr('inboxTools.labelSaved'));
        },
        onError: failed(tr('inboxTools.saveError')),
      },
    );
  };

  const confirmDelete = (l: Label) =>
    Alert.alert(tr('inboxTools.deleteTitle', { name: l.name }), tr('inboxTools.deleteBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('inboxTools.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          del.mutate(l.id, {
            onSuccess: () => {
              close();
              toast(tr('inboxTools.labelDeleted'));
            },
            onError: (e) => Alert.alert(tr('inboxTools.deleteError'), e.message),
          }),
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('inboxTools.newLabel')} onPress={() => setEditing(null)} />
      </TopBar>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => labels.refetch()} />}>
        <View style={{ gap: 6 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('inboxTools.labels')}
          </Text>
          {!!inbox && (
            <Text variant="secondary" muted sensitive numberOfLines={1}>
              {inbox.email_address}
            </Text>
          )}
          <Text variant="secondary" muted style={{ lineHeight: 18 }}>
            {tr('inboxTools.labelsIntro')}
          </Text>
        </View>

        {labels.isPending ? (
          <SkeletonList rows={4} flush />
        ) : labels.isError ? (
          <View style={{ gap: 12, alignItems: 'flex-start' }}>
            <Text muted>{tr('inbox.loadError')}</Text>
            <Pressable accessibilityRole="button" onPress={() => labels.refetch()} hitSlop={12}>
              <Text variant="bodyMedium">{tr('inbox.retry')}</Text>
            </Pressable>
          </View>
        ) : list.length === 0 ? (
          <Text muted>{tr('inboxTools.noLabels')}</Text>
        ) : (
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            {list.map((l, n) => (
              <Pressable
                key={l.id}
                accessibilityRole="button"
                accessibilityLabel={l.name}
                accessibilityHint={tr('inboxTools.editHint')}
                onPress={() => setEditing(l)}
                style={({ pressed }) => [styles.row, divider(t, n === list.length - 1), pressed && { opacity: 0.6 }]}>
                <View style={{ flex: 1, flexDirection: 'row' }}>
                  <LabelPill label={l} />
                </View>
                <ChevronRight size={16} color={t.muted} strokeWidth={2} />
              </Pressable>
            ))}
          </View>
        )}
        {list.length > 0 && (
          <Text variant="caption" muted style={{ lineHeight: 17 }}>
            {tr('inboxTools.count', { count: list.length })}
          </Text>
        )}
      </ScrollView>

      <LabelEditor
        visible={editing !== undefined}
        initial={editing ?? undefined}
        suggested={nextTone(list.map((l) => l.color))}
        busy={create.isPending || update.isPending || del.isPending}
        onSubmit={submit}
        onDelete={editing ? () => confirmDelete(editing) : undefined}
        onClose={close}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 10 },
});
