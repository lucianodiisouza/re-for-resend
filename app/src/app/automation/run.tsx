import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { RunStep } from '@/api/resend';
import { Pill } from '@/components/controls';
import { Group, TopBar } from '@/components/list';
import { STEP_ICON } from '@/components/steps';
import { ErrorScreen } from '@/components/error-screen';
import { SkeletonDetail } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { formatDuration, runColors, useAutomation, useCancelRun, useRun } from '@/features/automations';
import { parseApiDate } from '@/features/emails';
import { formatDateTime, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// One execution of an automation: which steps ran, how long each took and why one failed.
export default function RunScreen() {
  const { id, run } = useLocalSearchParams<{ id: string; run: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useRun(id, run);
  const automation = useAutomation(id);
  const cancel = useCancelRun();
  const r = q.data;

  if (!r) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        {q.isError ? (
          <ErrorScreen
            title={tr('automations.runError')}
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

  const c = runColors(t, r.status);
  const start = parseApiDate(r.started_at ?? r.created_at);
  const took = r.completed_at ? parseApiDate(r.completed_at) - start : null;
  const cancellable = r.status === 'running' || r.status === 'quota_exceeded';

  // Stops what's left of this run only; emails already sent stay sent and the automation stays on.
  const confirmCancel = () =>
    Alert.alert(tr('automations.cancelRunTitle'), tr('automations.cancelRunBody'), [
      { text: tr('automations.keepRun'), style: 'cancel' },
      {
        text: tr('automations.cancelRun'),
        style: 'destructive',
        onPress: () =>
          cancel.mutate(
            { id: id!, run: r.id },
            { onError: (e) => Alert.alert(tr('automations.actionError'), e.message) },
          ),
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => q.refetch()} />}>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row' }}>
            <Pill label={tr(`automations.runStatus.${r.status}`, { defaultValue: r.status })} fg={c.fg} bg={c.bg} />
          </View>
          <Text variant="detailTitle" sensitive accessibilityRole="header">
            {automation.data?.name ?? tr('automations.run')}
          </Text>
          <Text variant="secondary" muted style={{ fontFamily: fonts.mono }}>
            {[formatDateTime(start), took != null && formatDuration(took)].filter(Boolean).join(' · ')}
          </Text>
          <Text variant="caption" sensitive muted selectable style={{ fontFamily: fonts.mono }}>
            {r.id}
          </Text>
        </View>

        {cancellable && (
          <View style={{ flexDirection: 'row' }}>
            <Button
              label={cancel.isPending ? '…' : tr('automations.cancelRun')}
              kind="secondary"
              onPress={cancel.isPending ? undefined : confirmCancel}
            />
          </View>
        )}

        <Group title={tr('automations.steps')}>
          {r.steps.map((s, n) => (
            <StepRow key={`${s.key}-${n}`} step={s} last={n === r.steps.length - 1} />
          ))}
        </Group>
      </ScrollView>
    </View>
  );
}

const text = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));

function StepRow({ step, last }: { step: RunStep; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = runColors(t, step.status);
  const Icon = STEP_ICON[step.type];
  const start = step.started_at ? parseApiDate(step.started_at) : null;
  const took = start != null && step.completed_at ? parseApiDate(step.completed_at) - start : null;
  return (
    <View style={[styles.step, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider }]}>
      <View style={[styles.icon, { backgroundColor: t.fill }]}>
        {Icon && <Icon size={16} color={t.text} strokeWidth={2} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {tr(`automations.step.${step.type}`)}
          </Text>
          <Pill label={tr(`automations.runStatus.${step.status}`, { defaultValue: step.status })} fg={c.fg} bg={c.bg} />
        </View>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {[step.key, start != null && formatTime(start), took != null && formatDuration(took)]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {step.error != null && (
          <View style={[styles.box, { backgroundColor: t.warnBg }]}>
            <Text sensitive selectable color={t.warn} style={styles.mono}>
              {text(step.error)}
            </Text>
          </View>
        )}
        {step.output != null && (
          <View style={[styles.box, { backgroundColor: t.fill }]}>
            <Text sensitive selectable style={styles.mono}>
              {text(step.output).slice(0, 4000)}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  icon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  box: { borderRadius: radius.input, padding: 10 },
  mono: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 16 },
});
