import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  ArrowUp,
  Check,
  ChevronLeft,
  Forward,
  Inbox as InboxIcon,
  MailOpen,
  Paperclip,
  Plus,
  SlidersHorizontal,
  Tag,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ThreadEmail } from '@/api/inboxes';
import { Avatar, LabelDot, LabelPill } from '@/components/avatar';
import { LabelEditor, nextTone } from '@/components/label-editor';
import { SkeletonList, SkeletonRows } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import {
  parseAddress,
  plainBody,
  useCreateLabel,
  useInboxes,
  useLabels,
  useReply,
  useThreadEmails,
  useThreadEmailIfMissing,
  useSetThreadLabels,
  useThreadSummary,
  cachedThread,
  useTrashThread,
  useUpdateThread,
} from '@/features/inbox';
import { useLocalDraft } from '@/features/local-drafts';
import { daysAgo, formatDay, formatNumber, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

function useCachedThread(inboxId: string, threadId: string) {
  return cachedThread(useQueryClient(), inboxId, threadId);
}

const kb = (n: number) => `${formatNumber(Math.max(1, Math.round(n / 1024)))} KB`;

export default function ThreadScreen() {
  // `email`: the message a push is about (features/push.tsx).
  const { id, inbox: inboxId, email } = useLocalSearchParams<{ id: string; inbox: string; email?: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const thread = useCachedThread(inboxId, id);
  const summary = useThreadSummary(inboxId, id, !thread);
  const labelsNow = thread?.labels ?? summary.data?.labels;
  const inbox = useInboxes().data?.find((i) => i.id === inboxId);
  const emails = useThreadEmails(inboxId, id);
  const pushed = useThreadEmailIfMissing(inboxId, id, email, emails.data);
  const update = useUpdateThread(inboxId);
  const reply = useReply(inboxId, id);
  // An unsent reply stays on the device per thread until it is sent.
  const local = useLocalDraft(`reply.${id}`, '', (v) => !v.trim());
  const draft = local.value;
  const setDraft = local.set;
  const [labelsOpen, setLabelsOpen] = useState(false);
  const trash = useTrashThread(inboxId);

  const confirmTrash = () =>
    Alert.alert(tr('mail.trashTitle'), tr('mail.trashBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('mail.trash'),
        style: 'destructive',
        onPress: () =>
          trash.mutate(id, { onSuccess: () => router.back(), onError: () => Alert.alert(tr('inbox.loadError')) }),
      },
    ]);
  const scroll = useRef<ScrollViewInstance>(null);

  // Opening a thread reads it, like any mail client. A thread the cache does not know (opened from a
  // push or a link) is unread as far as we can tell, so it is marked too.
  useEffect(() => {
    if (!thread?.read) update.mutate({ threadId: id, read: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const msgs = useMemo(() => {
    const list = emails.data ?? [];
    const extra = pushed.data && !list.some((m) => m.id === pushed.data.id) ? pushed.data : null;
    return extra ? [...list, extra].sort((a, b) => a.received_at.localeCompare(b.received_at)) : list;
  }, [emails.data, pushed.data]);
  // Reply to the latest message from someone else; fall back to the latest one.
  const target = [...msgs].reverse().find((m) => m.direction === 'inbound') ?? msgs.at(-1);
  const replyName = target ? parseAddress(target.reply_to[0] ?? target.from).name : '';
  const subject = thread?.subject ?? msgs[0]?.subject ?? '';
  const archived = thread?.folder === 'archive';

  function send() {
    const text = draft.trim();
    if (!text || !target) return;
    reply.mutate(
      { emailId: target.id, text },
      {
        onSuccess: () => {
          setDraft('');
          toast(tr('toast.replySent'));
        },
        onError: () => Alert.alert(tr('inbox.sendError')),
      },
    );
  }

  // `back`: the action moves the thread out of view, so the screen closes after it.
  const actions = [
    {
      Icon: Forward,
      label: tr('mail.forward'),
      back: false,
      run: () =>
        target &&
        router.push({ pathname: '/mail/forward', params: { inbox: inboxId, thread: id, email: target.id, subject } }),
    },
    { Icon: Tag, label: tr('mail.labels'), back: false, run: () => setLabelsOpen(true) },
    archived
      ? {
          Icon: InboxIcon,
          label: tr('inbox.moveToInbox'),
          back: true,
          run: () => update.mutate({ threadId: id, folder: 'inbox' }),
        }
      : {
          Icon: Archive,
          label: tr('inbox.archive'),
          back: true,
          run: () => update.mutate({ threadId: id, folder: 'archive' }),
        },
    {
      Icon: MailOpen,
      label: tr('inbox.markUnread'),
      back: true,
      run: () => update.mutate({ threadId: id, read: false }),
    },
    { Icon: Trash2, label: tr('mail.trash'), back: false, run: confirmTrash },
  ];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: t.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('inbox.back')}
          onPress={() => router.back()}
          style={styles.icon}>
          <ChevronLeft size={24} color={t.text} strokeWidth={2} />
        </Pressable>
        <View style={{ flexDirection: 'row' }}>
          {actions.map(({ Icon, label, run, back }) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => {
                run();
                if (back) router.back();
              }}
              style={styles.icon}>
              <Icon size={20} color={t.text} strokeWidth={2} />
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.body}
        keyboardDismissMode="interactive"
        onContentSizeChange={() => msgs.length > 1 && scroll.current?.scrollToEnd({ animated: false })}>
        <View style={{ gap: 8 }}>
          {!!labelsNow?.length && (
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {labelsNow.map((l) => (
                <LabelPill key={l.id} label={l} />
              ))}
            </View>
          )}
          <Text variant="detailTitle" sensitive accessibilityRole="header" style={{ lineHeight: 29 }}>
            {subject || '—'}
          </Text>
          <Text variant="secondary" muted sensitive={!!inbox}>
            {tr('inbox.messages', { count: msgs.length || thread?.email_count || 0 })}
            {inbox ? ` · ${inbox.email_address}` : ''}
          </Text>
        </View>

        {emails.isPending ? (
          <SkeletonList rows={3} flush />
        ) : emails.isError ? (
          <Text muted>{tr('inbox.loadError')}</Text>
        ) : (
          msgs.map((m) => <Message key={m.id} m={m} />)
        )}
      </ScrollView>

      <View
        style={[
          styles.replyBar,
          { borderColor: t.border, backgroundColor: t.surface, paddingBottom: insets.bottom + 10 },
        ]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={tr('inbox.replyTo', { name: replyName })}
          placeholderTextColor={t.muted}
          accessibilityLabel={tr('inbox.reply')}
          multiline
          editable={!!target && !reply.isPending}
          style={[styles.input, { color: t.text, backgroundColor: t.bg, borderColor: t.border }]}
          maxFontSizeMultiplier={1.6}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('inbox.send')}
          disabled={!draft.trim() || reply.isPending}
          onPress={send}
          style={[styles.send, { backgroundColor: t.priBg }, (!draft.trim() || reply.isPending) && { opacity: 0.4 }]}>
          {reply.isPending ? (
            <ActivityIndicator color={t.priFg} />
          ) : (
            <ArrowUp size={20} color={t.priFg} strokeWidth={2.2} />
          )}
        </Pressable>
      </View>
      <LabelSheet
        visible={labelsOpen}
        inboxId={inboxId}
        threadId={id}
        current={labelsNow?.map((l) => l.id)}
        onClose={() => setLabelsOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

function LabelSheet({
  visible,
  inboxId,
  threadId,
  current,
  onClose,
}: {
  visible: boolean;
  inboxId: string;
  threadId: string;
  // undefined while the thread's labels are unknown: setting them would wipe the ones it has.
  current: string[] | undefined;
  onClose: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const labels = useLabels(visible ? inboxId : undefined);
  const setLabels = useSetThreadLabels(inboxId, threadId);
  const create = useCreateLabel(inboxId);
  const [on, setOn] = useState<string[]>(current ?? []);
  const [creating, setCreating] = useState(false);
  // The labels can arrive after the sheet opened (a thread fetched on its own); follow them while
  // nothing is being saved.
  const known = current?.join(',');
  const [seen, setSeen] = useState(known);
  if (known !== seen) {
    setSeen(known);
    if (current && !setLabels.isPending) setOn(current);
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onShow={() => setOn(current ?? [])}
      onRequestClose={onClose}>
      <Pressable style={[styles.scrim, { backgroundColor: t.scrim }]} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.surface, paddingBottom: insets.bottom + 12 }]}>
          <Text variant="header" style={{ paddingVertical: 8 }}>
            {tr('mail.labels')}
          </Text>
          {labels.isPending || !current ? (
            <SkeletonRows rows={3} dot />
          ) : (
            (labels.data ?? []).map((l) => {
              const checked = on.includes(l.id);
              return (
                <Pressable
                  key={l.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  onPress={() => {
                    // The whole set goes in one call (Set Thread Labels), so taps never race each other.
                    const next = checked ? on.filter((i) => i !== l.id) : [...on, l.id];
                    setOn(next);
                    setLabels.mutate(
                      { ids: next },
                      {
                        onError: (e) => {
                          setOn(current ?? []);
                          Alert.alert(tr('inboxTools.setError'), e.message);
                        },
                      },
                    );
                  }}
                  style={[styles.labelRow, { borderColor: t.divider }]}>
                  <LabelDot color={l.color} />
                  <Text style={{ flex: 1 }}>{l.name}</Text>
                  {checked && <Check size={18} color={t.text} strokeWidth={2.4} />}
                </Pressable>
              );
            })
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => setCreating(true)}
            style={[styles.labelRow, { borderColor: t.divider }]}>
            <Plus size={18} color={t.muted} strokeWidth={2} />
            <Text muted>{tr('mail.newLabel')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onClose();
              router.push({ pathname: '/labels', params: { inbox: inboxId } });
            }}
            style={[styles.labelRow, { borderBottomWidth: 0 }]}>
            <SlidersHorizontal size={18} color={t.muted} strokeWidth={2} />
            <Text muted>{tr('inboxTools.manageLabels')}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
      <LabelEditor
        visible={creating}
        suggested={nextTone((labels.data ?? []).map((l) => l.color))}
        busy={create.isPending}
        onClose={() => setCreating(false)}
        onSubmit={({ name, color }) =>
          create.mutate(
            { name, color },
            {
              onSuccess: () => setCreating(false),
              onError: (e) => Alert.alert(tr('inboxTools.createError'), e.message),
            },
          )
        }
      />
    </Modal>
  );
}

function Message({ m }: { m: ThreadEmail }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const who = parseAddress(m.from);
  const ms = Date.parse(m.received_at);
  const time = daysAgo(ms) === 0 ? formatTime(ms) : `${formatDay(ms)} · ${formatTime(ms)}`;
  const mine = m.direction === 'outbound';
  const body = useMemo(() => plainBody(m.html, m.text), [m.html, m.text]);
  return (
    <View style={[styles.msg, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={styles.msgHead}>
        <Avatar name={who.name} seed={who.address} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyMedium" numberOfLines={1} sensitive={!mine}>
            {mine ? tr('inbox.you') : who.name}
          </Text>
          <Text variant="caption" sensitive muted numberOfLines={1}>
            {who.address}
          </Text>
        </View>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {time}
        </Text>
      </View>
      <Text variant="body" sensitive selectable style={{ lineHeight: 22 }}>
        {body}
      </Text>
      {m.attachments?.map((a) => (
        <View key={a.id} style={[styles.file, { borderColor: t.border, backgroundColor: t.bg }]}>
          <Paperclip size={16} color={t.muted} strokeWidth={2} />
          <Text variant="secondary" sensitive numberOfLines={1} style={{ flex: 1 }}>
            {a.filename}
          </Text>
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {kb(a.size)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 20, paddingTop: 12 },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topBar: { paddingHorizontal: 8, flexDirection: 'row', justifyContent: 'space-between' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24, gap: 14 },
  msg: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 12 },
  msgHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  send: { width: 44, height: 44, borderRadius: radius.iconButton, alignItems: 'center', justifyContent: 'center' },
});
