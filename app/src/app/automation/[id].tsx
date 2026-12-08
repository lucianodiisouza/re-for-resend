import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { RunSummary } from '@/api/resend';
import { Chips, Pill, cardRow, divider } from '@/components/controls';
import { Group, TopBar } from '@/components/list';
import { Prompt } from '@/components/prompt';
import { STEP_ICON } from '@/components/steps';
import { ErrorScreen } from '@/components/error-screen';
import { SkeletonDetail, SkeletonRows } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { editedLabel, useSegments, useTemplates } from '@/features/audience';
import {
  describeStep,
  flatten,
  formatDuration,
  runColors,
  useAutomation,
  useDeleteAutomation,
  useDuplicateAutomation,
  useRenameAutomation,
  useRuns,
  useToggleAutomation,
  type RunFilter,
} from '@/features/automations';
import { parseApiDate } from '@/features/emails';
import { guard } from '@/lib/biometric';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const RUN_FILTERS: RunFilter[] = ['all', 'running', 'completed', 'failed', 'cancelled'];

export default function AutomationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useAutomation(id);
  const templates = useTemplates();
  const segments = useSegments();
  const toggle = useToggleAutomation();
  const rename = useRenameAutomation();
  const dup = useDuplicateAutomation();
  const del = useDeleteAutomation();
  const [renaming, setRenaming] = useState(false);
  const [runFilter, setRunFilter] = useState<RunFilter>('all');
  const runs = useRuns(id, runFilter);
  const runRows = (runs.data?.pages ?? []).flatMap((p) => p.data);
  const a = q.data;

  if (!a) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        {q.isError ? (
          <ErrorScreen
            title={tr('automations.loadError')}
            error={q.error}
            failedAt={q.errorUpdatedAt}
            onRetry={() => q.refetch()}
          />
        ) : (
          <SkeletonDetail />
        )}
      </View>
    );
  }

  const on = a.status === 'enabled';
  const fail = (e: Error) => Alert.alert(tr('automations.actionError'), e.message);
  const trigger = a.steps.find((s) => s.type === 'trigger')?.config.event_name as string | undefined;
  const flow = flatten(a);
  const names = {
    template: (tid: string) => templates.items.find((x) => x.id === tid || x.alias === tid)?.name,
    segment: (sid: string) => segments.data?.find((x) => x.id === sid)?.name,
  };

  // Turning it on means real events start sending real emails, so both directions confirm.
  const confirmToggle = (next: boolean) =>
    Alert.alert(
      tr(next ? 'automations.enableTitle' : 'automations.disableTitle', { name: a.name }),
      next ? tr('automations.enableBody', { event: trigger ?? '—' }) : tr('automations.disableBody'),
      [
        { text: tr('form.cancel'), style: 'cancel' },
        {
          text: tr(next ? 'automations.enable' : 'automations.disable'),
          style: next ? 'default' : 'destructive',
          onPress: () => toggle.mutate({ id: a.id, on: next }, { onError: fail }),
        },
      ],
    );

  const openEditor = (target: string) => router.push({ pathname: '/new/automation', params: { id: target } });

  // Resend refuses a new graph on an enabled automation: offer to turn it off (cancels runs in
  // progress) or to edit a copy.
  const editFlow = () => {
    if (!on) return openEditor(a.id);
    Alert.alert(tr('flowEdit.enabledTitle'), tr('flowEdit.enabledBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('flowEdit.editCopy'),
        onPress: () => dup.mutate(a.id, { onSuccess: (r) => openEditor(r.id), onError: fail }),
      },
      {
        text: tr('flowEdit.disableAndEdit'),
        style: 'destructive',
        onPress: () => toggle.mutate({ id: a.id, on: false }, { onSuccess: () => openEditor(a.id), onError: fail }),
      },
    ]);
  };

  const doDuplicate = () =>
    dup.mutate(a.id, {
      onSuccess: (r) => router.replace({ pathname: '/automation/[id]', params: { id: r.id } }),
      onError: fail,
    });

  const confirmDelete = () =>
    Alert.alert(tr('automations.deleteTitle', { name: a.name }), tr('automations.deleteBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('automations.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) && del.mutate(a.id, { onSuccess: () => router.back(), onError: fail }),
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      {/* The runs are the screen's own list (virtualized): an automation can run thousands of times. */}
      <FlatList
        data={runRows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => Promise.all([q.refetch(), runs.refetch()])} />}
        onEndReached={() => runs.hasNextPage && !runs.isFetchingNextPage && runs.fetchNextPage()}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row' }}>
                <Pill
                  label={tr(`automations.status.${a.status}`)}
                  fg={on ? t.ok : t.neutral}
                  bg={on ? t.okBg : t.fill}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityHint={tr('automations.rename')}
                onPress={() => setRenaming(true)}>
                <Text variant="detailTitle" sensitive accessibilityRole="header">
                  {a.name}
                </Text>
              </Pressable>
              <Text variant="secondary" muted>
                {editedLabel(tr, a.updated_at)}
              </Text>
            </View>

            {/* The whole row toggles: a bigger target than the switch, and one control for VoiceOver. */}
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={tr('automations.active')}
              accessibilityState={{ checked: on, busy: toggle.isPending }}
              disabled={toggle.isPending}
              onPress={() => confirmToggle(!on)}>
              <Card style={styles.toggle}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>{tr('automations.active')}</Text>
                  <Text variant="caption" muted>
                    {trigger ? tr('automations.activeHint', { event: trigger }) : tr('automations.noTrigger')}
                  </Text>
                </View>
                {toggle.isPending ? (
                  <ActivityIndicator color={t.muted} />
                ) : (
                  <Switch
                    accessible={false}
                    importantForAccessibility="no-hide-descendants"
                    value={on}
                    onValueChange={confirmToggle}
                    trackColor={{ true: t.priBg, false: t.fill }}
                    thumbColor={on ? t.priFg : t.surface}
                    ios_backgroundColor={t.fill}
                  />
                )}
              </Card>
            </Pressable>

            <View style={{ gap: 10 }}>
              <Group title={tr('automations.flow')}>
                {flow.map((f, n) => {
                  const Icon = STEP_ICON[f.step.type];
                  const detail = describeStep(tr, f.step, names);
                  return (
                    <View
                      key={f.step.key}
                      style={[
                        styles.step,
                        { paddingLeft: f.depth * 18 },
                        n < flow.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                      ]}>
                      <View style={[styles.icon, { backgroundColor: t.fill }]}>
                        {Icon && <Icon size={16} color={t.text} strokeWidth={2} />}
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        {!!f.via && f.via !== 'default' && (
                          <Text variant="caption" color={t.info}>
                            {tr(`automations.via.${f.via}`)}
                          </Text>
                        )}
                        <Text>{tr(`automations.step.${f.step.type}`)}</Text>
                        {!!detail && (
                          <Text variant="caption" sensitive muted numberOfLines={3} style={{ fontFamily: fonts.mono }}>
                            {detail}
                          </Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </Group>
              <View style={{ flexDirection: 'row' }}>
                <Button label={tr('flowEdit.edit')} kind="secondary" onPress={editFlow} />
              </View>
              {!!trigger && (
                <View style={{ flexDirection: 'row' }}>
                  <Button
                    label={tr('events.sendTest')}
                    kind="secondary"
                    onPress={() => router.push({ pathname: '/new/event-send', params: { event: trigger } })}
                  />
                </View>
              )}
            </View>

            <RunsHeader filter={runFilter} onFilter={setRunFilter} q={runs} />
          </View>
        }
        renderItem={({ item, index }) => (
          <RunRow automation={a.id} run={item} first={index === 0} last={index === runRows.length - 1} />
        )}
        ListFooterComponent={
          <View style={styles.foot}>
            {runs.isFetchingNextPage && <ActivityIndicator color={t.muted} />}

            <View style={styles.links}>
              <Pressable accessibilityRole="button" onPress={doDuplicate} disabled={dup.isPending} style={styles.link}>
                <Text>{dup.isPending ? '…' : tr('automations.duplicate')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.link}>
                <Text color={t.warn}>{tr('automations.delete')}</Text>
              </Pressable>
            </View>
          </View>
        }
      />
      <Prompt
        visible={renaming}
        title={tr('automations.rename')}
        initial={a.name}
        action={tr('automations.save')}
        busy={rename.isPending}
        onClose={() => setRenaming(false)}
        onSubmit={(name) => rename.mutate({ id: a.id, name }, { onSuccess: () => setRenaming(false), onError: fail })}
      />
    </View>
  );
}

function RunsHeader({
  filter,
  onFilter,
  q,
}: {
  filter: RunFilter;
  onFilter: (f: RunFilter) => void;
  q: ReturnType<typeof useRuns>;
}) {
  const { t: tr } = useTranslation();
  const empty = !q.isPending && !q.isError && !(q.data?.pages ?? []).some((p) => p.data.length);
  return (
    <View style={{ gap: 10, marginBottom: 10 }}>
      <Text variant="section">{tr('automations.runs')}</Text>
      <Chips
        value={filter}
        onChange={onFilter}
        options={RUN_FILTERS.map((f) => ({ value: f, label: tr(`automations.runFilter.${f}`) }))}
      />
      {q.isPending ? (
        <Group>
          <SkeletonRows rows={3} h={46} />
        </Group>
      ) : q.isError ? (
        <Text muted>{tr('automations.runsError')}</Text>
      ) : empty ? (
        <Text muted>{tr('automations.noRuns')}</Text>
      ) : null}
    </View>
  );
}

function RunRow({
  automation,
  run,
  first,
  last,
}: {
  automation: string;
  run: RunSummary;
  first: boolean;
  last: boolean;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = runColors(t, run.status);
  const start = parseApiDate(run.started_at ?? run.created_at);
  const took = run.completed_at ? parseApiDate(run.completed_at) - start : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/automation/run', params: { id: automation, run: run.id } })}
      style={({ pressed }) => [
        ...cardRow(t, first, last),
        { marginHorizontal: 0 },
        pressed && { backgroundColor: t.fill },
      ]}>
      <View style={[styles.run, divider(t, last)]}>
        <Text style={{ flex: 1, fontFamily: fonts.mono, fontSize: 13 }}>{formatDateTime(start)}</Text>
        {took != null && (
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {formatDuration(took)}
          </Text>
        )}
        <Pill label={tr(`automations.runStatus.${run.status}`)} fg={c.fg} bg={c.bg} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20 },
  head: { paddingTop: 4, gap: 20 },
  foot: { paddingTop: 20, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  icon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  run: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, minHeight: 44 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
});
