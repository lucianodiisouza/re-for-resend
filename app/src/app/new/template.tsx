import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { Template, TemplateInput } from '@/api/resend';
import { Chips } from '@/components/controls';
import { Field, Sheet, isEmail, splitEmails } from '@/components/form';
import { HtmlField } from '@/components/html-field';
import { Text } from '@/components/text';
import { useSaveTemplate } from '@/features/actions';
import { useTemplate } from '@/features/audience';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

type VarType = 'string' | 'number';
type Var = { uid: string; key: string; type: VarType; fallback: string };

// API rules: keys of ASCII letters, digits and "_", up to 50 characters; 50 variables at most; these
// names are reserved by Resend.
const KEY = /^[A-Za-z0-9_]{1,50}$/;
const RESERVED = ['FIRST_NAME', 'LAST_NAME', 'EMAIL', 'RESEND_UNSUBSCRIBE_URL', 'UNSUBSCRIBE_URL', 'contact', 'this'];
const MAX_VARS = 50;
// {{{KEY}}} or {{{KEY|fallback}}} in the HTML, subject or text.
const USED = /\{\{\{\s*([A-Za-z0-9_]+)\s*(?:\|[^}]*)?\}\}\}/g;
// "Name <a@b.com>" or "a@b.com".
const FROM = /^(?:[^<>]*<\s*[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+\s*>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/;

const toVar = (v: { key: string; type: string; fallback_value: string | number | null }): Var => ({
  uid: Crypto.randomUUID(),
  key: v.key,
  type: v.type === 'number' ? 'number' : 'string',
  fallback: v.fallback_value == null ? '' : String(v.fallback_value),
});
const listOf = (r: Template['reply_to']) => (Array.isArray(r) ? r : r ? [r] : []);

// Create a template, or edit one (`id`). HTML is required by the API; everything else is optional
// and can be overridden on each send. Saving never publishes: the detail screen does that.
export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const q = useTemplate(id);
  if (id && !q.data) return null;
  return <Editor template={id ? q.data : undefined} />;
}

function Editor({ template: x }: { template?: Template }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const navigation = useNavigation();
  const save = useSaveTemplate();
  const [initial] = useState(() => ({
    name: x?.name ?? '',
    alias: x?.alias ?? '',
    from: x?.from ?? '',
    subject: x?.subject ?? '',
    replyTo: listOf(x?.reply_to).join(', '),
    text: x?.text ?? '',
    html: x?.html ?? '',
    vars: (x?.variables ?? []).map(toVar),
  }));
  const [name, setName] = useState(initial.name);
  const [alias, setAlias] = useState(initial.alias);
  const [from, setFrom] = useState(initial.from);
  const [subject, setSubject] = useState(initial.subject);
  const [replyTo, setReplyTo] = useState(initial.replyTo);
  const [text, setText] = useState(initial.text);
  const [html, setHtml] = useState(initial.html);
  const [vars, setVars] = useState<Var[]>(initial.vars);
  const [savedId, setSavedId] = useState<string | null>(null);

  const replies = splitEmails(replyTo);
  const badReply = replies.find((r) => !isEmail(r));
  const badFrom = from.trim() && !FROM.test(from.trim());
  const badAlias = alias.trim() && !/^[A-Za-z0-9_.-]+$/.test(alias.trim());
  const varError = (v: Var, n: number) => {
    const k = v.key.trim();
    if (!k) return tr('tplEdit.keyRequired');
    if (!KEY.test(k)) return tr('tplEdit.keyInvalid');
    if (RESERVED.includes(k)) return tr('tplEdit.keyReserved', { key: k });
    if (vars.findIndex((o) => o.key.trim() === k) !== n) return tr('tplEdit.keyDuplicate');
    if (v.type === 'number' && v.fallback.trim() && !Number.isFinite(Number(v.fallback.trim())))
      return tr('tplEdit.fallbackNumber');
    return null;
  };
  const badVar = vars.some((v, n) => varError(v, n));
  const declared = new Set(vars.map((v) => v.key.trim()));
  const undeclared = [...new Set([...`${subject}\n${html}\n${text}`.matchAll(USED)].map((m) => m[1]))].filter(
    (k) => !declared.has(k) && !RESERVED.includes(k),
  );

  const varsJson = (l: Var[]) =>
    JSON.stringify(l.map(({ key, type, fallback }) => [key.trim(), type, fallback.trim()]));
  const changed = {
    name: name.trim() !== initial.name,
    alias: alias.trim() !== initial.alias,
    from: from.trim() !== initial.from,
    subject: subject !== initial.subject,
    replyTo: replyTo.trim() !== initial.replyTo,
    text: text !== initial.text,
    html: html !== initial.html,
    vars: varsJson(vars) !== varsJson(initial.vars),
  };
  const dirty = Object.values(changed).some(Boolean);
  const canSave =
    !!name.trim() &&
    !!html.trim() &&
    !badFrom &&
    !badReply &&
    !badAlias &&
    !badVar &&
    vars.length <= MAX_VARS &&
    (!x || dirty);

  const [leave, setLeave] = useState<{ action: Parameters<typeof navigation.dispatch>[0] } | null>(null);
  usePreventRemove(dirty && !savedId && !leave, ({ data }) =>
    Alert.alert(tr('tplEdit.discardTitle'), tr('tplEdit.discardBody'), [
      { text: tr('tplEdit.keepEditing'), style: 'cancel' },
      { text: tr('tplEdit.discard'), style: 'destructive', onPress: () => setLeave({ action: data.action }) },
    ]),
  );
  useEffect(() => {
    if (leave) navigation.dispatch(leave.action);
  }, [leave, navigation]);
  useEffect(() => {
    if (!savedId) return;
    if (x) router.back();
    else router.replace({ pathname: '/template/[id]', params: { id: savedId } });
  }, [savedId, x]);

  const submit = () => {
    const variables = vars.map((v) => {
      const f = v.fallback.trim();
      return {
        key: v.key.trim(),
        type: v.type,
        ...(f ? { fallback_value: v.type === 'number' ? Number(f) : f } : {}),
      };
    });
    // A new template sends what was filled; an edit sends only what changed. Variables go whole.
    const all: TemplateInput = {
      name: name.trim(),
      alias: alias.trim() || undefined,
      from: from.trim() || undefined,
      subject: subject.trim() || undefined,
      reply_to: replies.length ? replies : undefined,
      html,
      text: text.trim() ? text : undefined,
      variables: variables.length ? variables : undefined,
    };
    const body: TemplateInput = x
      ? {
          ...(changed.name && { name: all.name }),
          ...(changed.alias && { alias: alias.trim() }),
          ...(changed.from && { from: from.trim() }),
          ...(changed.subject && { subject: subject.trim() }),
          ...(changed.replyTo && { reply_to: replies }),
          ...(changed.html && { html }),
          ...(changed.text && { text }),
          ...(changed.vars && { variables }),
        }
      : all;
    save.mutate(
      { id: x?.id, body },
      {
        onSuccess: (r) => setSavedId(r.id ?? x?.id ?? ''),
        onError: (e) => Alert.alert(tr('tplEdit.saveError'), e.message),
      },
    );
  };

  const setVar = (uid: string, patch: Partial<Var>) =>
    setVars((l) => l.map((v) => (v.uid === uid ? { ...v, ...patch } : v)));
  const addVar = (key = '') => setVars((l) => [...l, { uid: Crypto.randomUUID(), key, type: 'string', fallback: '' }]);

  return (
    <Sheet
      title={x ? tr('tplEdit.editTitle') : tr('tplEdit.newTitle')}
      action={x ? tr('tplEdit.save') : tr('tplEdit.create')}
      canAct={canSave}
      busy={save.isPending}
      onAction={submit}>
      {x?.status === 'published' && (
        <Text variant="secondary" muted>
          {tr('tplEdit.publishedNote')}
        </Text>
      )}
      <Field
        label={tr('tplEdit.name')}
        value={name}
        onChangeText={setName}
        placeholder={tr('tplEdit.namePlaceholder')}
      />
      <Field
        label={tr('tplEdit.alias')}
        value={alias}
        onChangeText={setAlias}
        placeholder="reset-password"
        autoCapitalize="none"
        autoCorrect={false}
        mono
        error={badAlias ? tr('tplEdit.aliasInvalid') : null}
        hint={tr('tplEdit.aliasHint')}
      />
      <Field
        label={tr('tplEdit.from')}
        value={from}
        onChangeText={setFrom}
        placeholder={tr('common.ph.fromNamed')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={badFrom ? tr('tplEdit.fromInvalid') : null}
        hint={tr('tplEdit.overridable')}
      />
      <Field
        label={tr('tplEdit.subject')}
        value={subject}
        onChangeText={setSubject}
        placeholder={tr('tplEdit.subjectPlaceholder')}
      />
      <Field
        label={tr('tplEdit.replyTo')}
        value={replyTo}
        onChangeText={setReplyTo}
        placeholder={tr('tplEdit.optional')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={badReply ? tr('tplEdit.invalidEmail', { email: badReply }) : null}
      />

      <HtmlField value={html} onChange={setHtml} subject={subject} hint={tr('tplEdit.htmlHint')} />

      <View style={{ gap: 8 }}>
        <Text variant="section">{tr('tplEdit.variables')}</Text>
        {vars.length === 0 && (
          <Text variant="secondary" muted>
            {tr('tplEdit.noVariables')}
          </Text>
        )}
        {vars.map((v, n) => {
          const err = varError(v, n);
          return (
            <View
              key={v.uid}
              style={[styles.var, { backgroundColor: t.surface, borderColor: err ? t.warn : t.border }]}>
              <View style={styles.varHead}>
                <View style={{ flex: 1 }}>
                  <Field
                    label=""
                    accessibilityLabel={tr('tplEdit.key')}
                    value={v.key}
                    onChangeText={(s) => setVar(v.uid, { key: s })}
                    placeholder="PRODUCT_NAME"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    mono
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('tplEdit.removeVariable', { key: v.key || n + 1 })}
                  onPress={() => setVars((l) => l.filter((o) => o.uid !== v.uid))}
                  style={styles.icon}>
                  <Trash2 size={18} color={t.muted} strokeWidth={2} />
                </Pressable>
              </View>
              <Chips
                value={v.type}
                onChange={(type) => setVar(v.uid, { type })}
                options={(['string', 'number'] as const).map((k) => ({ value: k, label: tr(`tplEdit.type.${k}`) }))}
              />
              <Field
                label=""
                accessibilityLabel={tr('tplEdit.fallback')}
                value={v.fallback}
                onChangeText={(s) => setVar(v.uid, { fallback: s })}
                placeholder={tr('tplEdit.fallbackPlaceholder')}
                keyboardType={v.type === 'number' ? 'numbers-and-punctuation' : 'default'}
                autoCorrect={false}
              />
              {!!err && (
                <Text variant="caption" color={t.warn}>
                  {err}
                </Text>
              )}
            </View>
          );
        })}
        {undeclared.length > 0 && (
          <View style={{ gap: 4 }}>
            <Text variant="caption" muted>
              {tr('tplEdit.undeclared')}
            </Text>
            <View style={styles.undeclared}>
              {undeclared.map((k) => (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={tr('tplEdit.declare', { key: k })}
                  onPress={() => addVar(k)}
                  hitSlop={4}
                  style={[styles.chip, { borderColor: t.border }]}>
                  <Plus size={14} color={t.text} strokeWidth={2} />
                  <Text variant="secondary" style={{ fontFamily: fonts.mono }}>
                    {k}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        {vars.length < MAX_VARS && (
          <Pressable accessibilityRole="button" onPress={() => addVar()} style={styles.add}>
            <Plus size={18} color={t.text} strokeWidth={2} />
            <Text variant="bodyMedium">{tr('tplEdit.addVariable')}</Text>
          </Pressable>
        )}
        <Text variant="caption" muted>
          {tr('tplEdit.variablesHint')}
        </Text>
      </View>

      <Field
        label={tr('tplEdit.text')}
        value={text}
        onChangeText={setText}
        multiline
        placeholder={tr('tplEdit.textPlaceholder')}
        hint={tr('tplEdit.textHint')}
      />
      {!x && (
        <Text variant="caption" muted>
          {tr('tplEdit.draftNote')}
        </Text>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  var: { borderWidth: 1, borderRadius: radius.card, padding: 12, gap: 10 },
  varHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  undeclared: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.chip,
    paddingHorizontal: 12,
    minHeight: 36,
  },
});
