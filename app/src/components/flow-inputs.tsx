import { Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chips } from '@/components/controls';
import { Field } from '@/components/form';
import { Text } from '@/components/text';
import { useEvents } from '@/features/automations';
import {
  OPERATORS,
  UNITS,
  durationOk,
  formatDurationSpec,
  isFlat,
  needsValue,
  parseDuration,
  type Rule,
  type Unit,
} from '@/features/flow';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Small tappable suggestions under a field (event names, data paths). Tapping fills the field.
export function Suggestions({ items, onPick }: { items: string[]; onPick: (s: string) => void }) {
  const { t } = useTheme();
  if (!items.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 6 }}>
      {items.map((s) => (
        <Pressable
          key={s}
          accessibilityRole="button"
          onPress={() => onPick(s)}
          style={[styles.suggest, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text variant="caption" style={{ fontFamily: fonts.mono }} numberOfLines={1}>
            {s}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

// Event name, typed or picked from the events defined on the team.
export function EventField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
}) {
  const { t: tr } = useTranslation();
  const events = useEvents();
  const names = events.items.map((e) => e.name).filter((n) => n !== value);
  return (
    <View style={{ gap: 8 }}>
      <Field
        label={label}
        value={value}
        onChangeText={(s) => onChange(s.trim())}
        mono
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        placeholder="user.created"
        hint={tr('flowEdit.eventHint')}
      />
      <Suggestions items={names} onPick={onChange} />
    </View>
  );
}

// "3 days": an amount and a unit. A spec the app can't read ("1 week 2 days") stays editable as text.
export function DurationInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (s: string, ok: boolean) => void;
}) {
  const { t: tr } = useTranslation();
  const parsed = parseDuration(value);
  const [raw] = useState(() => !!value && !parsed);
  const [n, setN] = useState(parsed?.n ?? '1');
  const [unit, setUnit] = useState<Unit>(parsed?.unit ?? 'days');
  const num = Number(n);
  const ok = durationOk(num, unit);

  if (raw)
    return (
      <Field
        label={label}
        value={value}
        mono
        autoCapitalize="none"
        onChangeText={(s) => onChange(s, !!s.trim())}
        hint={tr('flowEdit.durationRaw')}
      />
    );

  const emit = (nn: string, u: Unit) => {
    const x = Number(nn);
    onChange(durationOk(x, u) ? formatDurationSpec(x, u) : '', durationOk(x, u));
  };
  return (
    <View style={{ gap: 8 }}>
      <Field
        label={label}
        value={n}
        keyboardType="number-pad"
        mono
        onChangeText={(s) => {
          const v = s.replace(/\D/g, '');
          setN(v);
          emit(v, unit);
        }}
        error={n && !ok ? tr('flowEdit.durationMax') : null}
      />
      <Chips
        value={unit}
        onChange={(u) => {
          setUnit(u);
          emit(n, u);
        }}
        options={UNITS.map((u) => ({ value: u, label: tr(`flowEdit.unit.${u}`) }))}
      />
    </View>
  );
}

// A value that is fixed (text, number, yes/no) or read from the automation's data ({ var: "event.x" }).
export type ValueKind = 'skip' | 'text' | 'number' | 'bool' | 'var';

export const kindOf = (v: unknown): ValueKind =>
  v === undefined
    ? 'skip'
    : v && typeof v === 'object' && 'var' in v
      ? 'var'
      : typeof v === 'boolean'
        ? 'bool'
        : typeof v === 'number'
          ? 'number'
          : 'text';

export function ValueInput({
  label,
  value,
  onChange,
  kinds,
  paths,
  labels,
}: {
  label: string;
  value: unknown;
  onChange: (v: unknown) => void;
  kinds: ValueKind[];
  paths: string[];
  labels?: Partial<Record<ValueKind, string>>;
}) {
  const { t: tr } = useTranslation();
  // A number still being typed is held as '' (reads as text): keep showing it as a number.
  const raw = kindOf(value);
  const kind: ValueKind = raw === 'text' && !kinds.includes('text') && kinds.includes('number') ? 'number' : raw;
  const [text, setText] = useState(() =>
    kind === 'var'
      ? String((value as { var: unknown }).var ?? '')
      : kind === 'skip' || kind === 'bool'
        ? ''
        : String(value ?? ''),
  );

  const switchTo = (k: ValueKind) => {
    if (k === kind) return;
    if (k === 'skip') onChange(undefined);
    else if (k === 'bool') onChange(true);
    else if (k === 'var') onChange({ var: text });
    else if (k === 'number') onChange(text.trim() && Number.isFinite(Number(text)) ? Number(text) : '');
    else onChange(text);
  };

  const setFromText = (s: string) => {
    setText(s);
    if (kind === 'var') onChange({ var: s.trim() });
    else if (kind === 'number') onChange(s.trim() && Number.isFinite(Number(s)) ? Number(s) : '');
    else onChange(s);
  };

  return (
    <View style={{ gap: 8 }}>
      <Text variant="section">{label}</Text>
      {kinds.length > 1 && (
        <Chips
          value={kind}
          onChange={switchTo}
          options={kinds.map((k) => ({ value: k, label: labels?.[k] ?? tr(`flowEdit.kind.${k}`) }))}
        />
      )}
      {kind === 'bool' ? (
        <Chips
          value={value ? 'yes' : 'no'}
          onChange={(v) => onChange(v === 'yes')}
          options={[
            { value: 'yes', label: tr('flowEdit.yes') },
            { value: 'no', label: tr('flowEdit.no') },
          ]}
        />
      ) : kind === 'skip' ? null : (
        <>
          <Field
            label=""
            accessibilityLabel={label}
            value={text}
            onChangeText={setFromText}
            mono={kind === 'var'}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={kind === 'number' ? 'numbers-and-punctuation' : 'default'}
            placeholder={kind === 'var' ? 'event.first_name' : undefined}
            error={kind === 'number' && text.trim() && !Number.isFinite(Number(text)) ? tr('contacts.notNumber') : null}
            hint={kind === 'var' ? tr('flowEdit.varHint') : undefined}
          />
          {kind === 'var' && <Suggestions items={paths.filter((p) => p !== text)} onPick={setFromText} />}
        </>
      )}
    </View>
  );
}

// A single rule or an all/any group of rules. Nested groups (from the dashboard) are edited as JSON.
export function RuleEditor({
  value,
  onChange,
  paths,
}: {
  value: Record<string, any> | null | undefined;
  onChange: (v: Record<string, any>) => void;
  paths: string[];
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [json, setJson] = useState(() => (isFlat(value) ? null : JSON.stringify(value, null, 2)));
  const [jsonError, setJsonError] = useState(false);
  // New rules get an id so React keeps each row's text state when one above is removed.
  const [ids, setIds] = useState<number[]>(() => rulesOf(value).map((_, i) => i));

  if (json != null)
    return (
      <Field
        label={tr('flowEdit.rules')}
        value={json}
        multiline
        mono
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        onChangeText={(s) => {
          setJson(s);
          try {
            onChange(JSON.parse(s));
            setJsonError(false);
          } catch {
            setJsonError(true);
          }
        }}
        error={jsonError ? tr('flowEdit.badJson') : null}
        hint={tr('flowEdit.nestedHint')}
      />
    );

  const rules = rulesOf(value);
  const match: 'and' | 'or' = value?.type === 'or' ? 'or' : 'and';
  const emit = (rs: Rule[], m = match) => onChange(rs.length === 1 ? rs[0] : { type: m, rules: rs });
  const set = (i: number, r: Partial<Rule>) => emit(rules.map((x, j) => (j === i ? { ...x, ...r } : x)));

  return (
    <View style={{ gap: 14 }}>
      {rules.length > 1 && (
        <Chips
          value={match}
          onChange={(m) => emit(rules, m)}
          options={[
            { value: 'and', label: tr('flowEdit.matchAll') },
            { value: 'or', label: tr('flowEdit.matchAny') },
          ]}
        />
      )}
      {rules.map((r, i) => (
        <View key={ids[i] ?? i} style={[styles.rule, { borderColor: t.border, backgroundColor: t.bg }]}>
          <View style={styles.ruleHead}>
            <Text variant="section">{tr('flowEdit.ruleN', { n: i + 1 })}</Text>
            {rules.length > 1 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('flowEdit.removeRule', { n: i + 1 })}
                hitSlop={10}
                onPress={() => {
                  setIds((x) => x.filter((_, j) => j !== i));
                  emit(rules.filter((_, j) => j !== i));
                }}>
                <Minus size={18} color={t.muted} strokeWidth={2} />
              </Pressable>
            )}
          </View>
          <Field
            label={tr('flowEdit.field')}
            value={r.field}
            mono
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            placeholder="event.plan"
            onChangeText={(s) => set(i, { field: s.trim() })}
          />
          <Suggestions items={paths.filter((p) => p !== r.field)} onPick={(s) => set(i, { field: s })} />
          <Chips
            value={r.operator}
            onChange={(op) => set(i, needsValue(op) ? { operator: op } : { operator: op, value: undefined })}
            options={OPERATORS.map((op) => ({ value: op, label: tr(`automations.op.${op}`) }))}
          />
          {needsValue(r.operator) && (
            <ValueInput
              label={tr('flowEdit.value')}
              value={r.value ?? ''}
              onChange={(v) => set(i, { value: v })}
              kinds={['text', 'number', 'bool', 'var']}
              paths={paths}
            />
          )}
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setIds((x) => [...x, Math.max(-1, ...x) + 1]);
          emit([...rules, { type: 'rule', field: '', operator: 'eq', value: '' }]);
        }}
        style={styles.add}>
        <Plus size={16} color={t.text} strokeWidth={2} />
        <Text variant="bodyMedium">{tr('flowEdit.addRule')}</Text>
      </Pressable>
    </View>
  );
}

function rulesOf(v: Record<string, any> | null | undefined): Rule[] {
  if (!v) return [{ type: 'rule', field: '', operator: 'eq', value: '' }];
  if (v.type === 'and' || v.type === 'or') return (v.rules ?? []) as Rule[];
  return [{ type: 'rule', field: v.field ?? '', operator: v.operator ?? 'eq', value: v.value }];
}

const styles = StyleSheet.create({
  suggest: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, minHeight: 32, justifyContent: 'center' },
  rule: { borderWidth: 1, borderRadius: radius.card, padding: 14, gap: 10 },
  ruleHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
});
