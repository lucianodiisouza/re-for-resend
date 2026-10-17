import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Archive, ArrowUp, ChevronLeft, Inbox as InboxIcon, MailOpen, Paperclip } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Thread, ThreadEmail } from '@/api/inboxes';
import { Avatar, LabelPill } from '@/components/avatar';
import { Text } from '@/components/text';
import { parseAddress, plainBody, useInboxes, useReply, useThreadEmails, useUpdateThread } from '@/features/inbox';
import { daysAgo, formatDay, formatNumber, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

function useCachedThread(inboxId: string, threadId: string) {
  const qc = useQueryClient();
  for (const [, d] of qc.getQueriesData<InfiniteData<{ data: Thread[] }>>({ queryKey: ['threads', inboxId] })) {
    const hit = d?.pages.flatMap((p) => p.data).find((t) => t.id === threadId);
    if (hit) return hit;
  }
  return undefined;
}

const kb = (n: number) => `${formatNumber(Math.max(1, Math.round(n / 1024)))} KB`;

export default function ThreadScreen() {
  const { id, inbox: inboxId } = useLocalSearchParams<{ id: string; inbox: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const thread = useCachedThread(inboxId, id);
  const inbox = useInboxes().data?.find((i) => i.id === inboxId);
  const emails = useThreadEmails(inboxId, id);
  const update = useUpdateThread(inboxId);
  const reply = useReply(inboxId, id);
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);

  // Opening a thread reads it, like any mail client.
  useEffect(() => {
    if (thread && !thread.read) update.mutate({ threadId: id, read: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const msgs = emails.data ?? [];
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
      { onSuccess: () => setDraft(''), onError: () => Alert.alert(tr('inbox.sendError')) },
    );
  }

  const actions = [
    archived
      ? { Icon: InboxIcon, label: tr('inbox.moveToInbox'), run: () => update.mutate({ threadId: id, folder: 'inbox' }) }
      : { Icon: Archive, label: tr('inbox.archive'), run: () => update.mutate({ threadId: id, folder: 'archive' }) },
    { Icon: MailOpen, label: tr('inbox.markUnread'), run: () => update.mutate({ threadId: id, read: false }) },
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
          {actions.map(({ Icon, label, run }) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => {
                run();
                router.back();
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
          {!!thread?.labels.length && (
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {thread.labels.map((l) => (
                <LabelPill key={l.id} label={l} />
              ))}
            </View>
          )}
          <Text variant="detailTitle" accessibilityRole="header" style={{ lineHeight: 29 }}>
            {subject || '—'}
          </Text>
          <Text variant="secondary" muted>
            {tr('inbox.messages', { count: msgs.length || thread?.email_count || 0 })}
            {inbox ? ` · ${inbox.email_address}` : ''}
          </Text>
        </View>

        {emails.isPending ? (
          <ActivityIndicator color={t.muted} style={{ marginTop: 24 }} />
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
    </KeyboardAvoidingView>
  );
}

function Message({ m }: { m: ThreadEmail }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const who = parseAddress(m.from);
  const ms = Date.parse(m.received_at);
  const time = daysAgo(ms) === 0 ? formatTime(ms) : `${formatDay(ms)} · ${formatTime(ms)}`;
  const mine = m.direction === 'outbound';
  return (
    <View style={[styles.msg, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={styles.msgHead}>
        <Avatar name={who.name} seed={who.address} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {mine ? tr('inbox.you') : who.name}
          </Text>
          <Text variant="caption" muted numberOfLines={1}>
            {who.address}
          </Text>
        </View>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          {time}
        </Text>
      </View>
      <Text variant="body" selectable style={{ lineHeight: 22 }}>
        {plainBody(m.html, m.text)}
      </Text>
      {m.attachments?.map((a) => (
        <View key={a.id} style={[styles.file, { borderColor: t.border, backgroundColor: t.bg }]}>
          <Paperclip size={16} color={t.muted} strokeWidth={2} />
          <Text variant="secondary" numberOfLines={1} style={{ flex: 1 }}>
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
