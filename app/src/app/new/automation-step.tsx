import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import type { StepType } from '@/api/resend';
import { Choice, Field, Sheet, isEmail } from '@/components/form';
import { DurationInput, EventField, RuleEditor, ValueInput } from '@/components/flow-inputs';
import { STEP_ICON } from '@/components/steps';
import { Text } from '@/components/text';
import { useContactProperties, useSegments, useTemplate, useTemplates, useTopics } from '@/features/audience';
import { useEvents } from '@/features/automations';
import {
  STEP_TYPES,
  allNodes,
  defaultConfig,
  find,
  insert,
  newKey,
  paramToRef,
  slots,
  stepOk,
  update,
  type Chain,
} from '@/features/flow';
import { getDraft, setRoot } from '@/features/flow-draft';
import { useTheme } from '@/theme/theme';

const NONE = 'none';

// One step of the flow being edited: pick a type (when adding), then its settings. Changes go back
// to the editor's draft; nothing is saved to Resend until the editor saves.
export default function StepSheet() {
  const { t: tr } = useTranslation();
  const p = useLocalSearchParams<{ key?: string; chain?: string; index?: string }>();
  const draft = getDraft();
  const existing = draft && p.key ? find(draft.root, p.key)?.node : undefined;
  const [type, setType] = useState<StepType | undefined>(existing?.type);
  if (!draft || (p.key && !existing)) return null;

  if (!type)
    return (
      <Sheet title={tr('flowEdit.addStep')}>
        <TypePicker onPick={setType} />
      </Sheet>
    );
  return <StepForm type={type} root={draft.root} stepKey={p.key} chain={p.chain} index={Number(p.index ?? 0)} />;
}

function TypePicker({ onPick }: { onPick: (t: StepType) => void }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      {STEP_TYPES.map((type, n) => {
        const Icon = STEP_ICON[type];
        return (
          <Pressable
            key={type}
            accessibilityRole="button"
            onPress={() => onPick(type)}
            style={({ pressed }) => [
              styles.type,
              n < STEP_TYPES.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
              pressed && { opacity: 0.7 },
            ]}>
            <View style={[styles.icon, { backgroundColor: t.fill }]}>
              <Icon size={16} color={t.text} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text>{tr(`automations.step.${type}`)}</Text>
              <Text variant="caption" muted>
                {tr(`flowEdit.about.${type}`)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function StepForm({
  type,
  root,
  stepKey,
  chain,
  index,
}: {
  type: StepType;
  root: Chain;
  stepKey?: string;
  chain?: string;
  index: number;
}) {
  const { t: tr } = useTranslation();
  const node = stepKey ? find(root, stepKey)?.node : undefined;
  const [config, setConfig] = useState<Record<string, any>>(() => structuredClone(node?.config ?? defaultConfig(type)));
  const patch = (x: Record<string, any>) => setConfig((c) => ({ ...c, ...x }));
  const paths = useDataPaths(root);
  const ok = stepOk({ type, config }) && (type !== 'send_email' || sendOk(config));

  const commit = () => {
    if (!stepKey) {
      setRoot(insert(root, paramToRef(chain ?? 'root'), index, { key: newKey(root, type), type, config }));
      return router.back();
    }
    // A wait that loses its timeout drops its "timed out" path: say how much goes with it.
    const lost =
      node && slots(node) && !slots({ type, config }) ? allNodes(node.branches?.timeout ?? { steps: [] }).length : 0;
    const apply = () => {
      setRoot(update(root, stepKey, config));
      router.back();
    };
    if (!lost) return apply();
    Alert.alert(tr('flowEdit.dropTimeoutTitle'), tr('flowEdit.dropTimeoutBody', { count: lost }), [
      { text: tr('form.cancel'), style: 'cancel' },
      { text: tr('flowEdit.remove'), style: 'destructive', onPress: apply },
    ]);
  };

  return (
    <Sheet
      title={tr(`automations.step.${type}`)}
      action={stepKey ? tr('flowEdit.done') : tr('flowEdit.add')}
      canAct={ok}
      onAction={commit}>
      <Text variant="secondary" muted>
        {tr(`flowEdit.about.${type}`)}
      </Text>
      {type === 'trigger' && (
        <EventField
          label={tr('flowEdit.event')}
          value={config.event_name ?? ''}
          onChange={(s) => patch({ event_name: s })}
        />
      )}
      {type === 'delay' && (
        <DurationInput
          label={tr('flowEdit.duration')}
          value={config.duration ?? ''}
          onChange={(duration) => patch({ duration })}
        />
      )}
      {type === 'wait_for_event' && <WaitForm config={config} patch={patch} setConfig={setConfig} paths={paths} />}
      {type === 'condition' && <RuleEditor value={config} onChange={(r) => setConfig(r)} paths={paths.all} />}
      {type === 'send_email' && <SendForm config={config} patch={patch} paths={paths.all} />}
      {type === 'add_to_segment' && <SegmentForm config={config} patch={patch} />}
      {type === 'contact_update' && <ContactForm config={config} setConfig={setConfig} paths={paths.all} />}
    </Sheet>
  );
}

// Data a rule or a value can read: the trigger event's fields, the contact, and events a wait step
// received. Field names come from the event schemas defined on the team.
function useDataPaths(root: Chain) {
  const events = useEvents();
  const props = useContactProperties();
  const nodes = allNodes(root);
  const schemaOf = (name: string) => Object.keys(events.items.find((e) => e.name === name)?.schema ?? {});
  const trigger = String(nodes.find((n) => n.type === 'trigger')?.config.event_name ?? '');
  const contact = [
    'contact.email',
    'contact.first_name',
    'contact.last_name',
    ...(props.data ?? []).map((d) => `contact.properties.${d.key}`),
  ];
  const event = schemaOf(trigger).map((f) => `event.${f}`);
  const waited = nodes
    .filter((n) => n.type === 'wait_for_event' && n.config.event_name)
    .flatMap((n) => schemaOf(n.config.event_name).map((f) => `wait_events.${n.config.event_name}.${f}`));
  return { all: [...event, ...contact, ...waited], event, contact, schemaOf };
}

function WaitForm({
  config,
  patch,
  setConfig,
  paths,
}: {
  config: Record<string, any>;
  patch: (x: Record<string, any>) => void;
  setConfig: (f: (c: Record<string, any>) => Record<string, any>) => void;
  paths: ReturnType<typeof useDataPaths>;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [timeout, setTimeoutOn] = useState(!!config.timeout);
  const [filter, setFilter] = useState(!!config.filter_rule);
  const without = (k: string) => setConfig(({ [k]: _, ...rest }) => rest);
  // In a filter, event.* is the incoming event; the triggering event is read through a value.
  const incoming = paths.schemaOf(config.event_name ?? '').map((f) => `event.${f}`);

  return (
    <>
      <EventField
        label={tr('flowEdit.event')}
        value={config.event_name ?? ''}
        onChange={(s) => patch({ event_name: s })}
      />
      <Toggle
        label={tr('flowEdit.timeout')}
        hint={tr('flowEdit.timeoutHint')}
        value={timeout}
        onChange={(on) => {
          setTimeoutOn(on);
          if (on) patch({ timeout: config.timeout || '3 days' });
          else without('timeout');
        }}
      />
      {timeout && (
        <DurationInput
          label={tr('flowEdit.timeoutAfter')}
          value={config.timeout ?? ''}
          onChange={(s, ok) => patch({ timeout: ok ? s : '' })}
        />
      )}
      <Toggle
        label={tr('flowEdit.filter')}
        hint={tr('flowEdit.filterHint')}
        value={filter}
        onChange={(on) => {
          setFilter(on);
          if (on) patch({ filter_rule: { type: 'rule', field: '', operator: 'eq', value: '' } });
          else without('filter_rule');
        }}
      />
      {filter && (
        <View style={{ borderLeftWidth: 1, borderColor: t.border, paddingLeft: 12 }}>
          <RuleEditor
            value={config.filter_rule}
            onChange={(r) => patch({ filter_rule: r })}
            paths={[...incoming, ...paths.contact]}
          />
        </View>
      )}
    </>
  );
}

function SendForm({
  config,
  patch,
  paths,
}: {
  config: Record<string, any>;
  patch: (x: Record<string, any>) => void;
  paths: string[];
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const templates = useTemplates();
  const topics = useTopics();
  const id: string = config.template?.id ?? '';
  const template = useTemplate(id || undefined);
  const vars: Record<string, unknown> = config.template?.variables ?? {};
  // Only published templates can be sent; the current one stays listed even if it isn't loaded.
  const published = templates.items.filter((x) => x.status === 'published');
  const options = published.map((x) => ({ value: x.id, label: x.name, sensitive: true }));
  if (id && !published.some((x) => x.id === id || x.alias === id))
    options.unshift({ value: id, label: id, sensitive: true });
  const keys = [...new Set([...(template.data?.variables ?? []).map((v) => v.key), ...Object.keys(vars)])];

  const setVar = (k: string, v: unknown) => {
    const next = { ...vars };
    if (v === undefined) delete next[k];
    else next[k] = v;
    patch({ template: { id, ...(Object.keys(next).length ? { variables: next } : {}) } });
  };
  const setOpt = (k: string, v: string) => {
    if (v.trim()) patch({ [k]: v.trim() });
    else patch({ [k]: undefined });
  };
  const badFrom = !!config.from && !fromOk(config.from);
  const badReply = !!config.reply_to && !isEmail(config.reply_to);

  return (
    <>
      {templates.isPending ? (
        <Text muted>…</Text>
      ) : options.length === 0 ? (
        <Text color={t.warn}>{tr('flowEdit.noTemplates')}</Text>
      ) : (
        <Choice
          label={tr('flowEdit.template')}
          value={id || undefined}
          onChange={(v) => patch({ template: { id: v } })}
          options={options}
          hint={tr('flowEdit.templateHint')}
        />
      )}
      {keys.map((k) => (
        <ValueInput
          key={`${id}:${k}`}
          label={k}
          value={vars[k]}
          onChange={(v) => setVar(k, v)}
          kinds={['skip', 'text', 'var']}
          paths={paths}
        />
      ))}
      <Text variant="section" style={{ marginTop: 4 }}>
        {tr('flowEdit.overrides')}
      </Text>
      <Field
        label={tr('compose.from')}
        value={config.from ?? ''}
        onChangeText={(s) => setOpt('from', s)}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder={template.data?.from ?? tr('flowEdit.templateDefault')}
        error={badFrom ? tr('compose.invalidEmail', { email: config.from }) : null}
      />
      <Field
        label={tr('compose.subject')}
        value={config.subject ?? ''}
        onChangeText={(s) => setOpt('subject', s)}
        placeholder={template.data?.subject ?? tr('flowEdit.templateDefault')}
      />
      <Field
        label={tr('compose.replyTo')}
        value={config.reply_to ?? ''}
        onChangeText={(s) => setOpt('reply_to', s)}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder={tr('flowEdit.templateDefault')}
        error={badReply ? tr('compose.invalidEmail', { email: config.reply_to }) : null}
      />
      {!!topics.data?.length && (
        <Choice
          label={tr('broadcasts.topic')}
          value={config.topic_id ?? NONE}
          onChange={(v) => patch({ topic_id: v === NONE ? undefined : v })}
          options={[
            { value: NONE, label: tr('newBroadcast.noTopic') },
            ...topics.data.map((x) => ({ value: x.id, label: x.name, sensitive: true })),
          ]}
          hint={tr('flowEdit.topicHint')}
        />
      )}
    </>
  );
}

// "a@b.com" or "Name <a@b.com>".
const fromOk = (s: string) => isEmail(/<([^>]+)>\s*$/.exec(s)?.[1] ?? s);
const sendOk = (c: Record<string, any>) => (!c.from || fromOk(c.from)) && (!c.reply_to || isEmail(c.reply_to));

function SegmentForm({ config, patch }: { config: Record<string, any>; patch: (x: Record<string, any>) => void }) {
  const { t: tr } = useTranslation();
  const segments = useSegments();
  if (segments.data?.length === 0) return <Text muted>{tr('newBroadcast.noSegments')}</Text>;
  return (
    <Choice
      label={tr('broadcasts.segment')}
      value={config.segment_id}
      onChange={(segment_id) => patch({ segment_id })}
      options={(segments.data ?? []).map((s) => ({ value: s.id, label: s.name, sensitive: true }))}
    />
  );
}

function ContactForm({
  config,
  setConfig,
  paths,
}: {
  config: Record<string, any>;
  setConfig: (f: (c: Record<string, any>) => Record<string, any>) => void;
  paths: string[];
}) {
  const { t: tr } = useTranslation();
  const defs = useContactProperties();
  const props: Record<string, unknown> = config.properties ?? {};
  const keys = [...new Set([...(defs.data ?? []).map((d) => d.key), ...Object.keys(props)])];

  const setField = (k: string, v: unknown) =>
    setConfig(({ [k]: _, ...rest }) => (v === undefined ? rest : { ...rest, [k]: v }));
  const setProp = (k: string, v: unknown) =>
    setConfig((c) => {
      const next = { ...(c.properties ?? {}) };
      if (v === undefined) delete next[k];
      else next[k] = v;
      const { properties: _, ...rest } = c;
      return Object.keys(next).length ? { ...rest, properties: next } : rest;
    });

  return (
    <>
      <Text variant="caption" muted>
        {tr('flowEdit.contactHint')}
      </Text>
      <ValueInput
        label={tr('newContact.first')}
        value={config.first_name}
        onChange={(v) => setField('first_name', v)}
        kinds={['skip', 'text', 'var']}
        paths={paths}
      />
      <ValueInput
        label={tr('newContact.last')}
        value={config.last_name}
        onChange={(v) => setField('last_name', v)}
        kinds={['skip', 'text', 'var']}
        paths={paths}
      />
      <ValueInput
        label={tr('flowEdit.unsubscribed')}
        value={config.unsubscribed}
        onChange={(v) => setField('unsubscribed', v)}
        kinds={['skip', 'bool', 'var']}
        paths={paths}
      />
      {keys.map((k) => (
        <ValueInput
          key={k}
          label={k}
          value={props[k]}
          onChange={(v) => setProp(k, v)}
          kinds={['skip', 'text', 'number', 'bool', 'var']}
          paths={paths}
        />
      ))}
    </>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { t } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={() => onChange(!value)}
      style={styles.toggle}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text>{label}</Text>
        <Text variant="caption" muted>
          {hint}
        </Text>
      </View>
      <Switch
        importantForAccessibility="no"
        accessibilityElementsHidden
        value={value}
        onValueChange={onChange}
        trackColor={{ true: t.priBg, false: t.fill }}
        thumbColor={value ? t.priFg : t.knobOff}
        ios_backgroundColor={t.fill}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14 },
  type: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
  icon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
});
