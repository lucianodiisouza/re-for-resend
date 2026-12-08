import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react-native';
import { Fragment, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { Automation, ConnectionType } from '@/api/resend';
import { Field, Sheet } from '@/components/form';
import { STEP_ICON } from '@/components/steps';
import { Text } from '@/components/text';
import { useSegments, useTemplates } from '@/features/audience';
import { describeStep, useAutomation, useSaveAutomation } from '@/features/automations';
import {
  allNodes,
  canMove,
  find,
  move,
  refToParam,
  remove,
  removedWith,
  slots,
  stepOk,
  toGraph,
  toTree,
  type Chain,
  type ChainRef,
  type Node,
} from '@/features/flow';
import { setDraft, setRoot, useDraft } from '@/features/flow-draft';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const START: Chain = { steps: [{ key: 'trigger', type: 'trigger', config: { event_name: '' } }] };

// Flow editor: the steps as a vertical list, a condition's paths indented under it. New automations
// are created disabled; an existing one must be disabled to save (Resend refuses otherwise).
export default function AutomationEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const q = useAutomation(id);
  if (id && !q.data) return null;
  return <Editor automation={id ? q.data : undefined} />;
}

function Editor({ automation: a }: { automation?: Automation }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const navigation = useNavigation();
  const save = useSaveAutomation();
  const templates = useTemplates();
  const segments = useSegments();
  const [initial] = useState(() => {
    const tree = a ? toTree(a) : { root: START, dropped: 0 };
    return { ...tree, name: a?.name ?? '', graph: JSON.stringify(toGraph(tree.root)) };
  });
  const [name, setName] = useState(initial.name);
  // Set once saved; navigation waits for the render that lifts the leave guard.
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    setDraft({ id: a?.id, root: initial.root, dropped: initial.dropped });
    return () => setDraft(null);
  }, [a?.id, initial]);

  const draft = useDraft();
  const root = draft?.root ?? initial.root;
  const graph = toGraph(root);
  const dirty = name.trim() !== initial.name || JSON.stringify(graph) !== initial.graph;
  const nodes = allNodes(root);
  const unready = nodes.filter((n) => !stepOk(n)).length;
  const enabled = a?.status === 'enabled';
  const canSave = !!name.trim() && unready === 0 && dirty && !enabled;

  // Leaving with edits asks first: a flow takes a while to put together. A confirmed leave lifts the
  // guard first and goes on after the render, or the guard would catch its own action again.
  const [leave, setLeave] = useState<{ action: Parameters<typeof navigation.dispatch>[0] } | null>(null);
  usePreventRemove(dirty && !savedId && !leave, ({ data }) =>
    Alert.alert(tr('flowEdit.discardTitle'), tr('flowEdit.discardBody'), [
      { text: tr('flowEdit.keepEditing'), style: 'cancel' },
      { text: tr('flowEdit.discard'), style: 'destructive', onPress: () => setLeave({ action: data.action }) },
    ]),
  );
  useEffect(() => {
    if (leave) navigation.dispatch(leave.action);
  }, [leave, navigation]);

  const names = {
    template: (tid: string) => templates.items.find((x) => x.id === tid || x.alias === tid)?.name,
    segment: (sid: string) => segments.data?.find((x) => x.id === sid)?.name,
  };

  useEffect(() => {
    if (!savedId) return;
    if (a) router.back();
    else router.replace({ pathname: '/automation/[id]', params: { id: savedId } });
  }, [savedId, a]);

  const submit = () =>
    save.mutate(
      { id: a?.id, name: name.trim(), graph },
      {
        onSuccess: (r) => setSavedId(r.id),
        onError: (e) => Alert.alert(tr('flowEdit.saveError'), e.message),
      },
    );

  const ctx: Ctx = {
    root,
    names,
    titleOf: (key) => {
      const n = find(root, key)?.node;
      return n ? tr(`automations.step.${n.type}`) : key;
    },
  };

  return (
    <Sheet
      title={a ? tr('flowEdit.editTitle') : tr('flowEdit.newTitle')}
      action={a ? tr('automations.save') : tr('flowEdit.create')}
      canAct={canSave}
      busy={save.isPending}
      onAction={submit}>
      {enabled && (
        <Text variant="secondary" color={t.warn}>
          {tr('flowEdit.enabledNote')}
        </Text>
      )}
      <Field
        label={tr('flowEdit.name')}
        value={name}
        onChangeText={setName}
        placeholder={tr('flowEdit.namePlaceholder')}
      />
      <View style={{ gap: 4 }}>
        <Text variant="section" style={{ marginBottom: 6 }}>
          {tr('automations.flow')}
        </Text>
        <ChainView chain={root} at="root" ctx={ctx} />
      </View>
      {draft && draft.dropped > 0 && (
        <Text variant="caption" muted>
          {tr('flowEdit.dropped', { count: draft.dropped })}
        </Text>
      )}
      {unready > 0 && (
        <Text variant="caption" color={t.warn}>
          {tr('flowEdit.unready', { count: unready })}
        </Text>
      )}
      {!a && (
        <Text variant="caption" muted>
          {tr('flowEdit.createdDisabled')}
        </Text>
      )}
    </Sheet>
  );
}

type Ctx = {
  root: Chain;
  names: Parameters<typeof describeStep>[2];
  titleOf: (key: string) => string;
};

function ChainView({ chain, at, ctx }: { chain: Chain; at: ChainRef; ctx: Ctx }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const last = chain.steps.at(-1);
  const open = !last || !slots(last);
  return (
    <View>
      {chain.steps.map((n, i) => (
        <Fragment key={n.key}>
          {/* Nothing goes before the trigger. */}
          {!(at === 'root' && i === 0) && <AddHere at={at} index={i} />}
          <StepRow node={n} ctx={ctx} />
          {slots(n)?.map((slot) => (
            <Branch key={slot} slot={slot} owner={n} ctx={ctx} />
          ))}
        </Fragment>
      ))}
      {open && <AddHere at={at} index={chain.steps.length} end />}
      {!!chain.jump && (
        <View style={[styles.jump, { borderColor: t.border }]}>
          <Text variant="caption" muted>
            {tr('flowEdit.joins', { step: ctx.titleOf(chain.jump) })}
          </Text>
        </View>
      )}
    </View>
  );
}

function Branch({ slot, owner, ctx }: { slot: ConnectionType; owner: Node; ctx: Ctx }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const chain = owner.branches?.[slot] ?? { steps: [] };
  return (
    <View style={styles.branch}>
      <Text variant="caption" color={t.info} style={styles.branchLabel}>
        {tr(`automations.via.${slot}`)}
      </Text>
      <View style={[styles.branchBody, { borderColor: t.border }]}>
        <ChainView chain={chain} at={{ key: owner.key, slot }} ctx={ctx} />
      </View>
    </View>
  );
}

function AddHere({ at, index, end }: { at: ChainRef; index: number; end?: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={end ? tr('flowEdit.addStep') : tr('flowEdit.addStepHere')}
      onPress={() =>
        router.push({ pathname: '/new/automation-step', params: { chain: refToParam(at), index: String(index) } })
      }
      style={styles.addHere}>
      <View style={[styles.line, { backgroundColor: t.border }]} />
      <View style={[styles.plus, { borderColor: t.border, backgroundColor: t.surface }]}>
        <Plus size={14} color={t.muted} strokeWidth={2.2} />
      </View>
      {end && (
        <Text variant="caption" muted>
          {tr('flowEdit.addStep')}
        </Text>
      )}
    </Pressable>
  );
}

function StepRow({ node: n, ctx }: { node: Node; ctx: Ctx }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const Icon = STEP_ICON[n.type];
  const ok = stepOk(n);
  const detail = describeStep(tr, { key: n.key, type: n.type, config: n.config }, ctx.names);
  const title = tr(`automations.step.${n.type}`);
  const up = canMove(ctx.root, n.key, -1);
  const down = canMove(ctx.root, n.key, 1);
  const deletable = n.type !== 'trigger';

  const edit = () => router.push({ pathname: '/new/automation-step', params: { key: n.key } });

  const confirmRemove = () => {
    const lost = removedWith(n);
    const drop = () => setRoot(remove(ctx.root, n.key));
    if (!lost) return drop();
    Alert.alert(tr('flowEdit.removeTitle', { step: title }), tr('flowEdit.removeBranchBody', { count: lost }), [
      { text: tr('form.cancel'), style: 'cancel' },
      { text: tr('flowEdit.remove'), style: 'destructive', onPress: drop },
    ]);
  };

  // VoiceOver/TalkBack reach move and delete from the row itself, without the small buttons.
  const actions = [
    ...(up ? [{ name: 'up', label: tr('flowEdit.moveUp') }] : []),
    ...(down ? [{ name: 'down', label: tr('flowEdit.moveDown') }] : []),
    ...(deletable ? [{ name: 'delete', label: tr('flowEdit.remove') }] : []),
  ];

  return (
    <View style={[styles.step, { backgroundColor: t.surface, borderColor: ok ? t.border : t.warn }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[title, detail, !ok && tr('flowEdit.needsSetup')].filter(Boolean).join(', ')}
        accessibilityHint={tr('flowEdit.editHint')}
        accessibilityActions={actions}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName;
          if (a === 'up') setRoot(move(ctx.root, n.key, -1));
          else if (a === 'down') setRoot(move(ctx.root, n.key, 1));
          else if (a === 'delete') confirmRemove();
        }}
        onPress={edit}
        style={({ pressed }) => [styles.stepMain, pressed && { opacity: 0.7 }]}>
        <View style={[styles.icon, { backgroundColor: t.fill }]}>
          {Icon && <Icon size={16} color={t.text} strokeWidth={2} />}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text>{title}</Text>
          {ok ? (
            !!detail && (
              <Text variant="caption" sensitive muted numberOfLines={2} style={{ fontFamily: fonts.mono }}>
                {detail}
              </Text>
            )
          ) : (
            <Text variant="caption" color={t.warn}>
              {tr('flowEdit.needsSetup')}
            </Text>
          )}
        </View>
      </Pressable>
      <View style={styles.tools} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {(up || down) && (
          <>
            <Tool disabled={!up} onPress={() => setRoot(move(ctx.root, n.key, -1))}>
              <ChevronUp size={18} color={up ? t.muted : t.border} strokeWidth={2} />
            </Tool>
            <Tool disabled={!down} onPress={() => setRoot(move(ctx.root, n.key, 1))}>
              <ChevronDown size={18} color={down ? t.muted : t.border} strokeWidth={2} />
            </Tool>
          </>
        )}
        {deletable && (
          <Tool onPress={confirmRemove}>
            <Trash2 size={17} color={t.muted} strokeWidth={2} />
          </Tool>
        )}
      </View>
    </View>
  );
}

function Tool({ children, onPress, disabled }: { children: React.ReactNode; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={4} style={styles.tool}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.card, paddingLeft: 12 },
  stepMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
  icon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  tool: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  addHere: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 19 },
  line: { position: 'absolute', left: 27, top: 0, bottom: 0, width: 1 },
  plus: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  branch: { marginTop: 10, marginLeft: 14 },
  branchLabel: { marginBottom: 4, fontFamily: fonts.medium },
  branchBody: { borderLeftWidth: 1, paddingLeft: 12 },
  jump: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.card, padding: 12, marginTop: 4 },
});
