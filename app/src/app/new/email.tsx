import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronRight, Image as ImageIcon, Paperclip, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import { BATCH_MAX, type BatchEmailBody, type SendEmailBody } from '@/api/resend';
import { useAuth } from '@/auth/auth';
import { activeTeam } from '@/auth/tokens';
import { Chips } from '@/components/controls';
import { Field, Sheet, isEmail, splitEmails } from '@/components/form';
import { HtmlField } from '@/components/html-field';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { MAX_ENCODED, encode, pickFiles, pickPhotos, totalEncoded, type Picked } from '@/features/attachments';
import { useTemplate, useTemplates, useTopics } from '@/features/audience';
import {
  BATCH_RECIPIENTS_MAX,
  BatchSendError,
  chunk,
  groupSig,
  useSendBatch,
  type BatchFailure,
  type BatchResult,
} from '@/features/batch';
import { scheduleAt, textToHtml, useSendEmail, useSenderDomains, type When } from '@/features/create';
import { useLocalDraft } from '@/features/local-drafts';
import { formatAgo, formatBytes, formatDateTime, formatNumber } from '@/lib/format';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// The last sender used, per team: another team's address would not be one of its domains.
const fromKey = () => `compose.from.${activeTeam()}`;
const WHEN: When[] = ['now', 'hour', 'tomorrow', 'monday'];

type Mode = 'text' | 'html' | 'template';
type Draft = {
  fromName: string;
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
  subject: string;
  body: string;
  html: string;
  mode: Mode;
  templateId: string;
  vars: Record<string, string>;
  tags: string;
  // "Name: value", one per line.
  headers: string;
  topicId: string;
  // One email per To recipient (POST /emails/batch) instead of one email to all of them.
  separate: boolean;
};
const EMPTY: Draft = {
  fromName: '',
  to: '',
  cc: '',
  bcc: '',
  replyTo: '',
  subject: '',
  body: '',
  html: '',
  mode: 'text',
  templateId: '',
  vars: {},
  tags: '',
  headers: '',
  topicId: '',
  separate: false,
};
const isEmpty = (d: Draft) =>
  ![d.to, d.cc, d.bcc, d.replyTo, d.subject, d.body, d.html, d.tags, d.headers].some((s) => s?.trim()) && !d.templateId;

// Tag names and values: ASCII letters, digits, "_" and "-", up to 256 characters (API rule).
const TAG = /^[A-Za-z0-9_-]{1,256}$/;
function parseTags(s: string): { tags: { name: string; value: string }[]; bad: string | null } {
  const tags: { name: string; value: string }[] = [];
  for (const part of s
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter(Boolean)) {
    const [name, ...rest] = part.split('=');
    const value = rest.join('=').trim();
    if (!TAG.test(name.trim()) || !TAG.test(value)) return { tags, bad: part };
    tags.push({ name: name.trim(), value });
  }
  return { tags, bad: null };
}

// Header names are RFC 5322 field names (printable ASCII, no spaces or colon); values are one line.
const HEADER = /^([!-9;-~]+)\s*:\s*(.*\S)$/;
function parseHeaders(s: string): { headers: Record<string, string>; bad: string | null } {
  const headers: Record<string, string> = {};
  for (const line of s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)) {
    const m = HEADER.exec(line);
    if (!m) return { headers, bad: line };
    headers[m[1]] = m[2];
  }
  return { headers, bad: null };
}

export default function Compose() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const params = useLocalSearchParams<{ to?: string; subject?: string }>();
  const { limited } = useAuth();
  const domains = useSenderDomains();
  const send = useSendEmail();
  const batch = useSendBatch();
  // The last sender used is remembered: most people send from one address.
  const last = prefs.get(fromKey()) ?? '';
  const [local, setLocal] = useState(last.split('@')[0] ?? '');
  const [pickedDomain, setDomain] = useState<string | undefined>(last.split('@')[1]);
  // Opened for someone specific (a contact, a reply), the form starts from that instead of the draft.
  const draft = useLocalDraft<Draft>(
    'email',
    { ...EMPTY, to: params.to ?? '', subject: params.subject ?? '' },
    isEmpty,
    !!(params.to || params.subject),
  );
  // Drafts saved by older versions lack the newer fields.
  const d = { ...EMPTY, ...draft.value };
  const field =
    <K extends keyof Draft>(k: K) =>
    (v: Draft[K]) =>
      draft.set((x) => ({ ...EMPTY, ...x, [k]: v }));
  const [when, setWhen] = useState<When>('now');
  const [more, setMore] = useState(() => !!(d.cc || d.bcc || d.tags || d.headers || d.topicId));
  const [files, setFiles] = useState<Picked[]>([]);
  const [encoding, setEncoding] = useState(false);
  // One idempotency key per distinct email: a second tap after a network error reuses it (Resend
  // answers with the first result instead of sending again); any edit makes a new one.
  const key = useRef<{ sig: string; key: string } | null>(null);
  // Separate sends: one key per request body (a group of up to 100), kept for this sheet's life, so
  // sending the same group again after a lost answer reuses its key and can't deliver twice.
  const batchKeys = useRef(new Map<string, string>());
  // After a separate send that left recipients out: what went, and what can be retried.
  const [pending, setPending] = useState<{ base: BatchEmailBody; sent: number; failed: BatchFailure[] } | null>(null);

  const template = useTemplate(d.mode === 'template' && d.templateId ? d.templateId : undefined);
  const templateVars = template.data?.variables ?? [];

  // Without full access the domain list is forbidden, so the sender is typed whole.
  const freeFrom = domains.isError;
  const [typed, setTyped] = useState(last);
  const domain =
    pickedDomain && domains.list.some((x) => x.name === pickedDomain) ? pickedDomain : domains.list[0]?.name;
  const address = freeFrom ? typed.trim() : local.trim() && domain ? `${local.trim()}@${domain}` : '';
  const recipients = splitEmails(d.to);
  const cc = splitEmails(d.cc);
  const bcc = splitEmails(d.bcc);
  const badTo = recipients.find((r) => !isEmail(r));
  // Separately, a repeated address would get two copies: each person once.
  const unique = [...new Map(recipients.map((r) => [r.toLowerCase(), r])).values()];
  const canSeparate = unique.length >= 2;
  const separate = d.separate && canSeparate;
  // What batch sending can't carry: attachments (not supported by the API), and Cc/Bcc, which would
  // get one copy per recipient. Never dropped quietly: the send stays blocked until they're removed.
  const blockers = separate
    ? [
        files.length > 0 && tr('batch.noAttachments'),
        cc.length + bcc.length > 0 && tr('batch.noCopies'),
        unique.length > BATCH_RECIPIENTS_MAX &&
          tr('batch.tooMany', { max: formatNumber(BATCH_RECIPIENTS_MAX), n: formatNumber(unique.length) }),
      ].filter((x): x is string => !!x)
    : [];
  const badCc = [...cc, ...bcc].find((r) => !isEmail(r));
  const badReply = d.replyTo.trim() && !isEmail(d.replyTo) ? d.replyTo : null;
  const tags = parseTags(d.tags);
  const headers = parseHeaders(d.headers);
  const size = totalEncoded(files);
  const tooBig = size > MAX_ENCODED;
  const missingVar = templateVars.find((v) => v.fallback_value == null && !d.vars[v.key]?.trim());
  const content =
    d.mode === 'template'
      ? !!d.templateId && !!template.data && !missingVar && !!(d.subject.trim() || template.data.subject)
      : d.mode === 'html'
        ? !!d.html.trim() && !!d.subject.trim()
        : !!d.body.trim() && !!d.subject.trim();
  const ready =
    isEmail(address) &&
    recipients.length > 0 &&
    (separate ? !blockers.length : recipients.length + cc.length + bcc.length <= 50) &&
    !badTo &&
    !badCc &&
    !badReply &&
    !tags.bad &&
    !headers.bad &&
    !tooBig &&
    content;
  const at = scheduleAt(when);

  const body = (): Omit<SendEmailBody, 'attachments'> => {
    const from = d.fromName.trim() ? `${d.fromName.trim()} <${address}>` : address;
    const vars = Object.fromEntries(
      Object.entries(d.vars).filter(([k, v]) => v.trim() && templateVars.some((x) => x.key === k)),
    );
    return {
      from,
      to: recipients,
      subject: d.subject.trim() || undefined,
      cc: cc.length ? cc : undefined,
      bcc: bcc.length ? bcc : undefined,
      reply_to: d.replyTo.trim() ? [d.replyTo.trim()] : undefined,
      scheduled_at: at,
      tags: tags.tags.length ? tags.tags : undefined,
      headers: Object.keys(headers.headers).length ? headers.headers : undefined,
      topic_id: d.topicId || undefined,
      ...(d.mode === 'template'
        ? { template: { id: d.templateId, variables: Object.keys(vars).length ? vars : undefined } }
        : d.mode === 'html'
          ? { html: d.html }
          : { text: d.body.trim(), html: textToHtml(d.body) }),
    };
  };

  const finishBatch = (r: BatchResult, base: BatchEmailBody, sentBefore: number) => {
    const sent = sentBefore + r.sent;
    if (r.failed.length) {
      setPending({ base, sent, failed: r.failed });
      // The saved draft keeps only who was left out: reopened later, it can't reach the others twice.
      draft.set((x) => ({ ...EMPTY, ...x, to: r.failed.flatMap((f) => f.to).join(', '), separate: true }));
      return;
    }
    setPending(null);
    draft.clear();
    prefs.set(fromKey(), address);
    router.back();
    toast(tr(base.scheduled_at ? 'batch.scheduled' : 'batch.sent', { count: sent, n: formatNumber(sent) }));
  };

  const runBatch = (
    base: BatchEmailBody,
    groups: { to: string[]; key: string }[],
    sentBefore: number,
    retry: boolean,
  ) =>
    batch.mutate(
      { base, groups, retry, notSent: tr('batch.notSent') },
      {
        onSuccess: (r) => finishBatch(r, base, sentBefore),
        onError: (e) => {
          if (e instanceof BatchSendError) finishBatch(e.result, base, sentBefore);
          else Alert.alert(tr('compose.error'), e.message);
        },
      },
    );

  const submitBatch = () => {
    // `to` is set per email; the shared body carries none.
    const base: BatchEmailBody = { ...body(), to: [] };
    const groups = chunk(unique).map((to) => {
      const sig = groupSig(base, to);
      let k = batchKeys.current.get(sig);
      if (!k) batchKeys.current.set(sig, (k = Crypto.randomUUID()));
      return { to, key: k };
    });
    runBatch(base, groups, 0, false);
  };

  // Only what failed goes again. A group whose request failed keeps its key (it may have gone out
  // with the answer lost); recipients the API rejected one by one go as a new body with a new key.
  const retryFailed = () => {
    if (!pending) return;
    runBatch(
      pending.base,
      pending.failed.map((f) => ({ to: f.to, key: f.key || Crypto.randomUUID() })),
      pending.sent,
      true,
    );
  };

  const submit = async () => {
    if (separate) return submitBatch();
    const base = body();
    const sig = JSON.stringify([base, files.map((f) => f.id)]);
    if (key.current?.sig !== sig) key.current = { sig, key: Crypto.randomUUID() };
    let attachments: SendEmailBody['attachments'];
    if (files.length) {
      setEncoding(true);
      try {
        attachments = await encode(files);
      } catch (e) {
        Alert.alert(tr('compose.attachError'), e instanceof Error ? e.message : undefined);
        return;
      } finally {
        setEncoding(false);
      }
    }
    send.mutate(
      { body: { ...base, attachments }, key: key.current.key },
      {
        onSuccess: (r) => {
          key.current = null;
          draft.clear();
          prefs.set(fromKey(), address);
          // Reading the email back needs full access; with sending only, the id is all there is.
          if (limited) {
            router.back();
            toast(tr('limited.sent'), { mono: r.id, sensitive: true });
          } else router.replace({ pathname: '/email/[id]', params: { id: r.id } });
        },
        onError: (e) => Alert.alert(tr('compose.error'), e.message),
      },
    );
  };

  const add = async (pick: () => Promise<Picked[]>) => {
    try {
      const picked = await pick();
      if (picked.length) setFiles((f) => [...f, ...picked]);
    } catch (e) {
      Alert.alert(tr('compose.attachError'), e instanceof Error ? e.message : undefined);
    }
  };

  const modes: Mode[] = limited ? ['text', 'html'] : ['text', 'html', 'template'];

  if (pending)
    return (
      <BatchResultView
        sent={pending.sent}
        failed={pending.failed}
        busy={batch.isPending}
        onRetry={retryFailed}
        // Back to the form, whose To already holds only the ones left out.
        onEdit={() => setPending(null)}
      />
    );

  return (
    <Sheet
      title={tr('compose.title')}
      action={when === 'now' ? tr('compose.send') : tr('compose.schedule')}
      canAct={!!ready}
      busy={send.isPending || batch.isPending || encoding}
      onAction={submit}>
      {draft.restoredAt != null && (
        <View style={styles.restored}>
          <Text variant="secondary" muted style={{ flex: 1 }}>
            {tr('compose.restored', { when: formatAgo(draft.restoredAt) })}
          </Text>
          <Pressable accessibilityRole="button" onPress={draft.reset} hitSlop={8} style={styles.clear}>
            <Text variant="secondary" color={t.text} style={{ fontFamily: fonts.medium }}>
              {tr('compose.clearDraft')}
            </Text>
          </Pressable>
        </View>
      )}
      {freeFrom ? (
        <Field
          label={tr('compose.from')}
          value={typed}
          onChangeText={setTyped}
          placeholder={tr('common.ph.from')}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          error={typed.trim() && !isEmail(typed) ? tr('compose.invalidEmail', { email: typed.trim() }) : null}
        />
      ) : domains.list.length === 0 && !domains.isPending ? (
        <Text muted>{tr('compose.noDomain')}</Text>
      ) : (
        <View style={{ gap: 10 }}>
          <Field
            label={tr('compose.from')}
            value={local}
            onChangeText={(s) => setLocal(s.replace(/@.*$/, ''))}
            placeholder={tr('common.ph.local')}
            autoCapitalize="none"
            autoCorrect={false}
            hint={address ? address : undefined}
          />
          {domains.list.length > 1 && (
            <Chips
              value={domain ?? ''}
              onChange={setDomain}
              options={domains.list.map((x) => ({ value: x.name, label: `@${x.name}`, sensitive: true }))}
            />
          )}
        </View>
      )}
      <Field
        label={tr('compose.fromName')}
        value={d.fromName}
        onChangeText={field('fromName')}
        placeholder={tr('compose.fromNamePlaceholder')}
      />
      <Field
        label={tr('compose.to')}
        value={d.to}
        onChangeText={(to) =>
          // Back to one recipient: the switch goes away, and so does its choice, so a second address
          // added later starts with one shared email again.
          draft.set((x) => ({
            ...EMPTY,
            ...x,
            to,
            separate: !!x?.separate && new Set(splitEmails(to).map((r) => r.toLowerCase())).size >= 2,
          }))
        }
        placeholder={tr('common.ph.emails')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={badTo ? tr('compose.invalidEmail', { email: badTo }) : null}
        hint={recipients.length > 1 ? tr('compose.recipients', { count: recipients.length }) : undefined}
      />
      {canSeparate && (
        <View style={{ gap: 8 }}>
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={styles.switchRow}>
              <Text style={{ flex: 1 }}>{tr('batch.separate')}</Text>
              <Switch
                accessibilityLabel={tr('batch.separate')}
                value={separate}
                onValueChange={field('separate')}
                trackColor={{ true: t.priBg, false: t.fill }}
                thumbColor={separate ? t.priFg : t.knobOff}
                ios_backgroundColor={t.fill}
              />
            </View>
          </View>
          <Text variant="caption" muted style={{ lineHeight: 17 }}>
            {separate
              ? tr('batch.separateOn', {
                  count: unique.length,
                  n: formatNumber(unique.length),
                  requests: Math.ceil(unique.length / BATCH_MAX),
                })
              : tr('batch.separateOff')}
          </Text>
          {blockers.map((b) => (
            <Text key={b} variant="caption" color={t.warn} style={{ lineHeight: 17 }}>
              {b}
            </Text>
          ))}
        </View>
      )}
      <Field
        label={tr('compose.replyTo')}
        value={d.replyTo}
        onChangeText={field('replyTo')}
        placeholder={tr('compose.optional')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={badReply ? tr('compose.invalidEmail', { email: badReply }) : null}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: more }}
        onPress={() => setMore(!more)}
        style={styles.more}>
        {more ? (
          <ChevronDown size={18} color={t.text} strokeWidth={2} />
        ) : (
          <ChevronRight size={18} color={t.text} strokeWidth={2} />
        )}
        <Text variant="bodyMedium">{tr('compose.more')}</Text>
      </Pressable>
      {more && (
        <View style={{ gap: 20 }}>
          <Field
            label={tr('compose.cc')}
            value={d.cc}
            onChangeText={field('cc')}
            placeholder={tr('compose.optional')}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />
          <Field
            label={tr('compose.bcc')}
            value={d.bcc}
            onChangeText={field('bcc')}
            placeholder={tr('compose.optional')}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            error={badCc ? tr('compose.invalidEmail', { email: badCc }) : null}
          />
          <Field
            label={tr('compose.tags')}
            value={d.tags}
            onChangeText={field('tags')}
            placeholder={tr('common.ph.tags')}
            autoCapitalize="none"
            autoCorrect={false}
            mono
            error={tags.bad ? tr('compose.badTag', { tag: tags.bad }) : null}
            hint={tr('compose.tagsHint')}
          />
          <Field
            label={tr('compose.headers')}
            value={d.headers}
            onChangeText={field('headers')}
            placeholder={tr('common.ph.headers')}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            mono
            style={{ minHeight: 88 }}
            error={headers.bad ? tr('compose.badHeader', { header: headers.bad }) : null}
            hint={tr('compose.headersHint')}
          />
          {!limited && <TopicPicker value={d.topicId} onChange={field('topicId')} />}
        </View>
      )}
      {!separate && recipients.length + cc.length + bcc.length > 50 && (
        <Text variant="caption" color={t.warn}>
          {tr('compose.tooMany')}
        </Text>
      )}

      <View style={{ gap: 8 }}>
        <Text variant="section">{tr('compose.content')}</Text>
        <Chips
          value={d.mode}
          onChange={field('mode')}
          options={modes.map((m) => ({ value: m, label: tr(`compose.mode.${m}`) }))}
        />
      </View>
      {d.mode !== 'template' || !template.data?.subject ? (
        <Field label={tr('compose.subject')} value={d.subject} onChangeText={field('subject')} />
      ) : (
        <Field
          label={tr('compose.subject')}
          value={d.subject}
          onChangeText={field('subject')}
          placeholder={template.data.subject}
          hint={tr('compose.templateSubject')}
        />
      )}
      {d.mode === 'text' && (
        <Field label={tr('compose.message')} value={d.body} onChangeText={field('body')} multiline />
      )}
      {d.mode === 'html' && <HtmlField value={d.html} onChange={field('html')} subject={d.subject} />}
      {d.mode === 'template' && (
        <TemplatePicker
          value={d.templateId}
          onChange={(id) => draft.set((x) => ({ ...EMPTY, ...x, templateId: id, vars: {} }))}
          loading={template.isPending && !!d.templateId}
          variables={templateVars}
          values={d.vars}
          onVar={(k, v) => draft.set((x) => ({ ...EMPTY, ...x, vars: { ...x.vars, [k]: v } }))}
        />
      )}

      <View style={{ gap: 8 }}>
        <Text variant="section">{tr('compose.attachments')}</Text>
        {files.length > 0 && (
          <View style={[styles.files, { backgroundColor: t.surface, borderColor: t.border }]}>
            {files.map((f, n) => (
              <View
                key={f.id}
                style={[
                  styles.file,
                  n < files.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                ]}>
                <Text style={{ flex: 1 }} numberOfLines={1} sensitive>
                  {f.name}
                </Text>
                <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                  {formatBytes(f.size)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('compose.removeAttachment', { name: f.name })}
                  onPress={() => setFiles((l) => l.filter((x) => x.id !== f.id))}
                  hitSlop={10}
                  style={styles.remove}>
                  <X size={16} color={t.muted} strokeWidth={2} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
        <View style={styles.attachRow}>
          <Pressable accessibilityRole="button" onPress={() => add(pickFiles)} style={styles.attach}>
            <Paperclip size={18} color={t.text} strokeWidth={2} />
            <Text variant="bodyMedium">{tr('compose.addFile')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => add(pickPhotos)} style={styles.attach}>
            <ImageIcon size={18} color={t.text} strokeWidth={2} />
            <Text variant="bodyMedium">{tr('compose.addPhoto')}</Text>
          </Pressable>
        </View>
        {files.length > 0 && (
          <Text variant="caption" color={tooBig ? t.warn : t.muted}>
            {tr(tooBig ? 'compose.attachTooBig' : 'compose.attachSize', {
              size: formatBytes(size),
              max: formatBytes(MAX_ENCODED),
            })}
          </Text>
        )}
      </View>

      <View style={{ gap: 8 }}>
        <Text variant="section">{tr('compose.when')}</Text>
        <Chips
          value={when}
          onChange={setWhen}
          options={WHEN.map((w) => ({ value: w, label: tr(`compose.at.${w}`) }))}
        />
        {at && (
          <Text variant="caption" muted>
            {tr('compose.scheduledFor', { when: formatDateTime(Date.parse(at)) })}
          </Text>
        )}
      </View>
    </Sheet>
  );
}

// After a separate send that left recipients out: how many went, who didn't and why, and a retry
// of only those (the sheet's action). Editing goes back to the form with just the failed addresses.
function BatchResultView({
  sent,
  failed,
  busy,
  onRetry,
  onEdit,
}: {
  sent: number;
  failed: BatchFailure[];
  busy: boolean;
  onRetry: () => void;
  onEdit: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const rows = failed.flatMap((f) => f.to.map((to) => ({ to, reason: f.reasons[to] ?? '' })));
  const SHOWN = 50;
  return (
    <Sheet title={tr('compose.title')} action={tr('batch.retry')} canAct={!busy} busy={busy} onAction={onRetry}>
      <View style={{ gap: 6 }}>
        <Text variant="bodyMedium">
          {tr('batch.partialTitle', { count: rows.length, n: formatNumber(rows.length) })}
        </Text>
        <Text variant="secondary" muted>
          {tr('batch.partialBody', { n: formatNumber(sent) })}
        </Text>
      </View>
      <View style={[styles.files, { backgroundColor: t.surface, borderColor: t.border }]}>
        {rows.slice(0, SHOWN).map((r, n, list) => (
          <View
            key={r.to}
            style={[
              styles.failedRow,
              n < list.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
            ]}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.mono }} sensitive>
              {r.to}
            </Text>
            {!!r.reason && (
              <Text variant="caption" color={t.warn}>
                {r.reason}
              </Text>
            )}
          </View>
        ))}
      </View>
      {rows.length > SHOWN && (
        <Text variant="caption" muted>
          {tr('batch.more', { n: formatNumber(rows.length - SHOWN) })}
        </Text>
      )}
      <Text variant="caption" muted style={{ lineHeight: 17 }}>
        {tr('batch.retryHint')}
      </Text>
      <Pressable accessibilityRole="button" onPress={onEdit} disabled={busy} style={styles.attach}>
        <Text variant="bodyMedium">{tr('batch.edit')}</Text>
      </Pressable>
    </Sheet>
  );
}

// Published templates only: drafts cannot be sent. Loaded only when the template mode is chosen.
function TemplatePicker({
  value,
  onChange,
  loading,
  variables,
  values,
  onVar,
}: {
  value: string;
  onChange: (id: string) => void;
  loading: boolean;
  variables: { key: string; fallback_value: string | number | null }[];
  values: Record<string, string>;
  onVar: (key: string, v: string) => void;
}) {
  const { t: tr } = useTranslation();
  const list = useTemplates();
  const published = list.items.filter((x) => x.status === 'published');
  if (list.isPending) return <Text muted>{tr('common.loading')}</Text>;
  if (!published.length) return <Text muted>{tr('compose.noTemplates')}</Text>;
  return (
    <View style={{ gap: 16 }}>
      <Chips
        value={value}
        onChange={onChange}
        options={published.map((x) => ({ value: x.id, label: x.name, sensitive: true }))}
      />
      {loading && <Text muted>{tr('common.loading')}</Text>}
      {variables.map((v) => (
        <Field
          key={v.key}
          label={v.key}
          value={values[v.key] ?? ''}
          onChangeText={(s) => onVar(v.key, s)}
          placeholder={v.fallback_value != null ? String(v.fallback_value) : tr('compose.required')}
          autoCorrect={false}
        />
      ))}
    </View>
  );
}

function TopicPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t: tr } = useTranslation();
  const topics = useTopics();
  if (!topics.data?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text variant="section">{tr('compose.topic')}</Text>
      <Chips
        value={value}
        onChange={onChange}
        options={[
          { value: '', label: tr('compose.noTopic') },
          ...topics.data.map((x) => ({ value: x.id, label: x.name, sensitive: true })),
        ]}
      />
      <Text variant="caption" muted>
        {tr('compose.topicHint')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  restored: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: -8 },
  clear: { minHeight: 44, justifyContent: 'center' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  files: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  remove: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  attachRow: { flexDirection: 'row', gap: 20, flexWrap: 'wrap' },
  attach: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  card: { borderWidth: 1, borderRadius: radius.input, paddingHorizontal: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  failedRow: { gap: 2, paddingVertical: 10, minHeight: 48, justifyContent: 'center' },
});
