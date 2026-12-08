import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ChevronDown, ChevronLeft, ChevronRight, Paperclip, Reply } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AuthResult, ReceivedEmail } from '@/api/resend';
import { ErrorScreen } from '@/components/error-screen';
import { Bone, Pulse, SkeletonDetail } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Card } from '@/components/ui';
import { parseApiDate } from '@/features/emails';
import { authColors, splitAddress, useReceivedAttachments, useReceivedEmail } from '@/features/received';
import { track } from '@/lib/analytics';
import { formatBytes, formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const MAX_BODY = 20_000;

// The text part when there is one, otherwise the HTML without tags.
function bodyOf(e: ReceivedEmail) {
  const raw =
    e.text ??
    (e.html ?? '')
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n\s*\n+/g, '\n\n');
  const s = raw.trim();
  return s.length > MAX_BODY ? `${s.slice(0, MAX_BODY)}\n…` : s;
}

// An email received on one of the team's receiving domains.
export default function ReceivedDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useReceivedEmail(id);
  const e = q.data;
  const files = e?.attachments ?? [];
  const attachments = useReceivedAttachments(id, files.length > 0);
  const [headersOpen, setHeadersOpen] = useState(false);

  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('email.back')}
        onPress={() => router.back()}
        style={styles.iconButton}>
        <ChevronLeft size={24} color={t.text} strokeWidth={2} />
      </Pressable>
    </View>
  );

  if (!e) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {topBar}
        {q.isError ? (
          <ErrorScreen
            title={tr('received.loadError')}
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

  const full = e.html != null || e.text != null || e.headers != null; // list placeholders have none
  const body = full ? bodyOf(e) : '';
  const from = splitAddress(e.from);
  const replyTo = splitAddress(e.reply_to[0] ?? e.from).address;
  const subject = e.subject ?? '';

  const reply = () =>
    router.push({
      pathname: '/new/email',
      params: { to: replyTo, subject: /^re:/i.test(subject) ? subject : `Re: ${subject}` },
    });

  const copyId = () =>
    (track('copied', { what: 'received_id' }), Clipboard.setStringAsync(e.id)).then(() => toast(tr('common.copied')));

  const open = (url: string | undefined, target: string) => {
    if (!url) return Alert.alert(tr('received.downloadError'));
    track('link_opened', { target });
    WebBrowser.openBrowserAsync(url);
  };

  const headers = Object.entries(e.headers ?? {});

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {topBar}
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <View style={{ gap: 8 }}>
          <Text variant="caption" muted>
            {tr('received.receivedAt', { when: formatDateTime(parseApiDate(e.created_at)) })}
          </Text>
          <Text variant="detailTitle" sensitive accessibilityRole="header" style={{ lineHeight: 29 }}>
            {subject || tr('received.noSubject')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('email.copyId')}
            onPress={copyId}
            hitSlop={8}
            style={{ alignSelf: 'flex-start' }}>
            <Text variant="caption" muted sensitive style={{ fontFamily: fonts.mono }}>
              {e.id}
            </Text>
          </Pressable>
        </View>

        <Card style={{ paddingHorizontal: 16, overflow: 'hidden' }}>
          <View style={{ marginBottom: -1 }}>
            <Field label={tr('email.from')}>{from.name ? `${from.name} <${from.address}>` : from.address}</Field>
            <Field label={tr('email.to')}>{e.to.join(', ')}</Field>
            {!!e.cc.length && <Field label={tr('email.cc')}>{e.cc.join(', ')}</Field>}
            {!!e.reply_to.length && <Field label={tr('email.replyTo')}>{e.reply_to.join(', ')}</Field>}
            {!!e.received_for?.length && (
              <Field label={tr('received.receivedFor')}>{e.received_for.join(', ')}</Field>
            )}
            {!!e.authentication && (
              <Field label={tr('received.auth')}>
                <View style={styles.auth}>
                  {(['spf', 'dkim', 'dmarc'] as const).map((k) => (
                    <AuthPill key={k} name={k.toUpperCase()} result={e.authentication![k]} />
                  ))}
                </View>
              </Field>
            )}
          </View>
        </Card>

        <View style={{ gap: 10 }}>
          <Text variant="section">{tr('received.content')}</Text>
          <Card style={{ padding: 16, gap: 12 }}>
            {full ? (
              <Text variant="secondary" muted={!body} sensitive={!!body} selectable>
                {body || tr('email.noContent')}
              </Text>
            ) : (
              <Pulse>
                {[92, 84, 88, 90, 56].map((w) => (
                  <Bone key={w} w={`${w}%`} h={10} style={{ marginVertical: 3.5 }} />
                ))}
              </Pulse>
            )}
            {!!e.html && (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/email/rendered', params: { id: e.id, kind: 'received' } })}
                style={({ pressed }) => [
                  styles.smallButton,
                  { borderColor: t.border, backgroundColor: pressed ? t.fill : t.surface },
                ]}>
                <Text variant="secondary" style={{ fontFamily: fonts.medium }}>
                  {tr('email.viewRendered')}
                </Text>
              </Pressable>
            )}
          </Card>
        </View>

        {files.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text variant="section">{tr('email.attachments', { count: files.length })}</Text>
            <Card style={{ paddingHorizontal: 16 }}>
              {files.map((a, n) => (
                <Pressable
                  key={a.id}
                  accessibilityRole="link"
                  disabled={attachments.isPending}
                  onPress={() => open(attachments.data?.find((x) => x.id === a.id)?.download_url, 'received_attachment')}
                  style={[
                    styles.attachment,
                    n < files.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                    attachments.isPending && { opacity: 0.5 },
                  ]}>
                  <Paperclip size={16} color={t.muted} strokeWidth={2} />
                  <Text sensitive style={{ flex: 1 }} numberOfLines={1}>
                    {a.filename}
                  </Text>
                  <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                    {formatBytes(a.size)}
                  </Text>
                </Pressable>
              ))}
            </Card>
          </View>
        )}

        {headers.length > 0 && (
          <View style={{ gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: headersOpen }}
              onPress={() => setHeadersOpen((v) => !v)}
              style={styles.disclosure}>
              {headersOpen ? (
                <ChevronDown size={16} color={t.text} strokeWidth={2} />
              ) : (
                <ChevronRight size={16} color={t.text} strokeWidth={2} />
              )}
              <Text variant="section">{tr('received.headers', { count: headers.length })}</Text>
            </Pressable>
            {headersOpen && (
              <Card style={{ padding: 14, gap: 8 }}>
                {headers.map(([k, v]) => (
                  <Text key={k} sensitive selectable style={styles.mono}>
                    <Text style={[styles.mono, { fontFamily: fonts.monoMedium }]}>{k}</Text>: {v}
                  </Text>
                ))}
              </Card>
            )}
          </View>
        )}

        <View style={styles.links}>
          {!!e.raw && (
            <Pressable
              accessibilityRole="link"
              onPress={() => open(e.raw?.download_url, 'received_raw')}
              style={styles.link}>
              <Text>{tr('received.raw')}</Text>
            </Pressable>
          )}
          {!!e.message_id && (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                (track('copied', { what: 'message_id' }), Clipboard.setStringAsync(e.message_id)).then(() =>
                  toast(tr('common.copied')),
                )
              }
              style={styles.link}>
              <Text>{tr('received.copyMessageId')}</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <View style={[styles.actions, { borderColor: t.border, paddingBottom: insets.bottom + 8 }]}>
        <Pressable
          accessibilityRole="button"
          onPress={reply}
          style={({ pressed }) => [styles.action, { backgroundColor: t.priBg }, pressed && { opacity: 0.8 }]}>
          <Reply size={18} color={t.priFg} strokeWidth={2} />
          <Text style={{ fontFamily: fonts.semibold }} color={t.priFg}>
            {tr('received.reply')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function AuthPill({ name, result }: { name: string; result: AuthResult }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = authColors(t, result);
  const label = tr(`received.authResult.${result}`, { defaultValue: result });
  return (
    <View accessibilityLabel={`${name}: ${label}`} style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.monoMedium }}>
        {name}
      </Text>
    </View>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useTheme();
  return (
    <View style={[styles.field, { borderColor: t.divider }]}>
      <Text variant="secondary" muted style={{ fontSize: 14 }}>
        {label}
      </Text>
      {typeof children === 'string' ? (
        <Text variant="secondary" sensitive style={{ fontSize: 14, flexShrink: 1, textAlign: 'right' }} selectable>
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 8, flexDirection: 'row', justifyContent: 'space-between' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  field: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  auth: { flexDirection: 'row', gap: 6 },
  pill: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  smallButton: {
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: 'center',
  },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  mono: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 17 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
  actions: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1 },
  action: {
    minHeight: 52,
    borderRadius: radius.button,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
