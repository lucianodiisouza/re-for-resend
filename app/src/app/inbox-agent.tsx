import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Switch, View } from 'react-native';

import { AGENT_ACTIONS, AGENT_TONES, type AgentAction, type AgentTone, type InboxAgent } from '@/api/inboxes';
import { Choice, Field, Sheet } from '@/components/form';
import { Bone, Pulse, SkeletonField } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useInboxAgent, useInboxes, useUpdateInboxAgent } from '@/features/inbox';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

const MAX = 4000;
const NONE = 'none';
type ToneChoice = AgentTone | typeof NONE;

// Settings of the inbox's built-in agent (?inbox=): instructions, tone and the actions it may take.
// Opened from the inbox edit sheet and from the inbox switcher.
export default function InboxAgentScreen() {
  const { inbox: inboxId } = useLocalSearchParams<{ inbox: string }>();
  const { t: tr } = useTranslation();
  const agent = useInboxAgent(inboxId);

  if (agent.isError) {
    return (
      <Sheet title={tr('inboxTools.agentTitle')}>
        <Text muted>{tr('inboxTools.agentLoadError')}</Text>
      </Sheet>
    );
  }
  if (!agent.data) {
    return (
      <Sheet title={tr('inboxTools.agentTitle')} action={tr('inboxTools.save')} canAct={false}>
        <Pulse style={{ gap: 20 }}>
          <Bone w="90%" h={12} />
          <SkeletonField h={140} />
          <SkeletonField h={180} />
        </Pulse>
      </Sheet>
    );
  }
  return <Form inboxId={inboxId} agent={agent.data} />;
}

function Form({ inboxId, agent }: { inboxId: string; agent: InboxAgent }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const inbox = useInboxes().data?.find((i) => i.id === inboxId);
  const update = useUpdateInboxAgent(inboxId);
  const [instructions, setInstructions] = useState(agent.instructions ?? '');
  const [tone, setTone] = useState<ToneChoice>(agent.tone ?? NONE);
  const [actions, setActions] = useState<AgentAction[]>(agent.actions ?? []);

  const text = instructions.trim();
  const nextInstructions = text || null;
  const nextTone = tone === NONE ? null : tone;
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const instrChanged = nextInstructions !== (agent.instructions?.trim() || null);
  const toneChanged = nextTone !== agent.tone;
  const actionsChanged = !sameSet(actions, agent.actions ?? []);
  const tooLong = text.length > MAX;
  const canSave = (instrChanged || toneChanged || actionsChanged) && !tooLong;
  // The agent runs once there are instructions and at least one action.
  const running = !!nextInstructions && actions.length > 0;

  const toggle = (a: AgentAction, on: boolean) =>
    setActions((x) => (on ? AGENT_ACTIONS.filter((k) => k === a || x.includes(k)) : x.filter((k) => k !== a)));

  // Only the fields that changed go to the API.
  const save = () =>
    update.mutate(
      {
        ...(instrChanged ? { instructions: nextInstructions } : {}),
        ...(toneChanged ? { tone: nextTone } : {}),
        ...(actionsChanged ? { actions } : {}),
      },
      {
        onSuccess: () => {
          toast(tr('inboxTools.agentSaved'));
          router.back();
        },
        onError: (e) => Alert.alert(tr('inboxTools.agentSaveError'), e.message),
      },
    );

  return (
    <Sheet
      title={tr('inboxTools.agentTitle')}
      action={tr('inboxTools.save')}
      canAct={canSave}
      busy={update.isPending}
      onAction={save}>
      <View style={{ gap: 6 }}>
        {!!inbox && (
          <Text variant="data" sensitive numberOfLines={1}>
            {inbox.email_address}
          </Text>
        )}
        <Text variant="secondary" muted style={{ lineHeight: 18 }}>
          {tr('inboxTools.agentIntro')}
        </Text>
      </View>

      <View style={[styles.status, { backgroundColor: running ? t.okBg : t.fill }]}>
        <View style={[styles.dot, { backgroundColor: running ? t.ok : t.neutral }]} />
        <Text variant="secondary" color={running ? t.ok : t.text} style={{ flex: 1 }}>
          {running ? tr('inboxTools.agentOn') : tr('inboxTools.agentOff')}
        </Text>
      </View>

      <Field
        label={tr('inboxTools.instructions')}
        value={instructions}
        onChangeText={setInstructions}
        placeholder={tr('inboxTools.instructionsPlaceholder')}
        multiline
        error={tooLong ? tr('inboxTools.instructionsTooLong', { max: formatNumber(MAX) }) : null}
        hint={`${formatNumber(text.length)} / ${formatNumber(MAX)} · ${tr('inboxTools.instructionsHint')}`}
      />

      <Choice<ToneChoice>
        label={tr('inboxTools.tone')}
        value={tone}
        onChange={setTone}
        options={[
          { value: NONE, label: tr('inboxTools.toneNone') },
          ...AGENT_TONES.map((k) => ({ value: k, label: tr(`inboxTools.tones.${k}`) })),
        ]}
      />

      <View style={{ gap: 6 }}>
        <Text variant="section">{tr('inboxTools.actions')}</Text>
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          {AGENT_ACTIONS.map((a, n) => {
            const on = actions.includes(a);
            return (
              <View
                key={a}
                style={[
                  styles.switchRow,
                  n < AGENT_ACTIONS.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderColor: t.divider,
                  },
                ]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>{tr(`inboxTools.actionNames.${a}`)}</Text>
                  <Text variant="caption" muted style={{ lineHeight: 16 }}>
                    {tr(`inboxTools.actionHints.${a}`)}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel={tr(`inboxTools.actionNames.${a}`)}
                  value={on}
                  onValueChange={(v) => toggle(a, v)}
                  trackColor={{ true: t.priBg, false: t.fill }}
                  thumbColor={on ? t.priFg : t.knobOff}
                  ios_backgroundColor={t.fill}
                />
              </View>
            );
          })}
        </View>
        <Text variant="caption" muted style={{ lineHeight: 17 }}>
          {tr('inboxTools.actionsHint')}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.input, padding: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
});
