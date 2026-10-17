import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ChevronLeft, Link2, Paperclip } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Email } from '@/api/resend';
import { ErrorScreen } from '@/components/error-screen';
import { Bone, Pulse, SkeletonDetail } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Card } from '@/components/ui';
import { useAttachments, useReschedule } from '@/features/actions';
import { scheduleAt, type When } from '@/features/create';
import { parseApiDate, statusColors, useCancelEmail, useEmail, useResendEmail, useShareEmail } from '@/features/emails';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { guard } from '@/lib/biometric';
import { track } from '@/lib/analytics';

// Plain-text preview: the text part when there is one, otherwise the HTML without tags.
function previewOf(e: Email) {
  const raw =
    e.text ??
    (e.html ?? '')
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"');
  return raw.replace(/\s+/g, ' ').trim().slice(0, 400);
}

export default function EmailDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useEmail(id);
  const share = useShareEmail();
  const resend = useResendEmail();
  const cancel = useCancelEmail();
  const attachments = useAttachments(id);
  const reschedule = useReschedule();

  // Same presets as composing: a phone picks "later today / tomorrow", not a minute.
  const onReschedule = () => {
    const at = (w: When) => {
      const iso = scheduleAt(w);
      if (iso)
        reschedule.mutate({ id, at: iso }, { onError: (err) => Alert.alert(tr('email.rescheduleError'), err.message) });
    };
    Alert.alert(tr('email.reschedule'), undefined, [
      ...(['hour', 'tomorrow', 'monday'] as const).map((w) => ({ text: tr(`compose.at.${w}`), onPress: () => at(w) })),
      { text: tr('form.cancel'), style: 'cancel' as const },
    ]);
  };
  const [copied, setCopied] = useState(false);
  const e = q.data;

  async function copyId() {
    track('copied', { what: 'email_id' });
    await Clipboard.setStringAsync(id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function onShare() {
    try {
      const { url } = await share.mutateAsync(id);
      await Share.share({ url, message: url });
    } catch {
      Alert.alert(tr('email.shareError'));
    }
  }

  function onResend(full: Email) {
    Alert.alert(tr('email.resendTitle'), tr('email.resendBody', { to: full.to.join(', ') }), [
      { text: tr('email.keep'), style: 'cancel' },
      {
        text: tr('email.resendConfirm'),
        onPress: () =>
          resend.mutate(full, {
            onSuccess: () => toast(tr('email.resendDone')),
            onError: () => Alert.alert(tr('email.resendError')),
          }),
      },
    ]);
  }

  function onCancel() {
    Alert.alert(tr('email.cancelTitle'), tr('email.cancelBody'), [
      { text: tr('email.keep'), style: 'cancel' },
      {
        text: tr('email.cancelConfirm'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          cancel.mutate(id, {
            onError: () => Alert.alert(tr('email.cancelError')),
          }),
      },
    ]);
  }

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
            title={tr('email.loadError')}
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

  const c = statusColors(t, e.last_event);
  const status = tr(`emails.status.${e.last_event}`, {
    defaultValue: e.last_event,
  });
  const full = e.html != null || e.text != null; // placeholder rows from the list have neither
  const scheduled = e.last_event === 'scheduled';
  const preview = full ? previewOf(e) : '';

  // Retrieve Email only has the last event, creation and schedule times. Show what is known, newest first.
  const events: {
    label: string;
    sub?: string;
    time?: string;
    color: string;
  }[] = [];
  if (!['queued', 'sent', 'scheduled'].includes(e.last_event)) {
    events.push({ label: status, sub: tr('email.lastEvent'), color: c.fg });
  }
  if (e.scheduled_at) {
    events.push({
      label: tr('email.scheduledFor'),
      time: formatDateTime(parseApiDate(e.scheduled_at)),
      color: scheduled ? c.fg : t.neutral,
    });
  }
  events.push({
    label: tr('email.created'),
    time: formatDateTime(parseApiDate(e.created_at)),
    color: t.neutral,
  });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {topBar}
      <ScrollView contentContainerStyle={styles.body}>
        <View style={{ gap: 8 }}>
          <View style={[styles.pill, { backgroundColor: c.bg }]}>
            <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.medium }}>
              {status}
            </Text>
          </View>
          <Text variant="detailTitle" sensitive accessibilityRole="header" style={{ lineHeight: 29 }}>
            {e.subject || '—'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('email.copyId')}
            accessibilityHint={e.id}
            onPress={copyId}
            hitSlop={8}
            style={{ alignSelf: 'flex-start' }}>
            <Text variant="caption" muted sensitive={!copied} style={{ fontFamily: fonts.mono }}>
              {copied ? tr('email.copied') : e.id}
            </Text>
          </Pressable>
        </View>

        <Card style={{ paddingHorizontal: 16, overflow: 'hidden' }}>
          {/* Pulls the last row's divider under the card edge. */}
          <View style={{ marginBottom: -1 }}>
            <Field label={tr('email.from')}>{e.from}</Field>
            <Field label={tr('email.to')}>{e.to.join(', ')}</Field>
            {!!e.cc?.length && <Field label={tr('email.cc')}>{e.cc.join(', ')}</Field>}
            {!!e.bcc?.length && <Field label={tr('email.bcc')}>{e.bcc.join(', ')}</Field>}
            {!!e.reply_to?.length && <Field label={tr('email.replyTo')}>{e.reply_to.join(', ')}</Field>}
            {!!e.tags?.length && (
              <Field label={tr('email.tags')}>
                <View style={styles.tags}>
                  {e.tags.map((tag) => (
                    <View key={tag.name} style={[styles.tag, { backgroundColor: t.fill }]}>
                      <Text variant="caption" sensitive style={{ fontFamily: fonts.mono }}>
                        {tag.value ? `${tag.name}:${tag.value}` : tag.name}
                      </Text>
                    </View>
                  ))}
                </View>
              </Field>
            )}
          </View>
        </Card>

        <View>
          <Text variant="section" style={{ paddingBottom: 12 }}>
            {tr('email.timeline')}
          </Text>
          {events.map((ev, i) => (
            <View key={ev.label} style={{ flexDirection: 'row', gap: 14 }}>
              <View style={{ alignItems: 'center', width: 14 }}>
                <View
                  style={[
                    styles.node,
                    {
                      backgroundColor: ev.color,
                      borderColor: t.bg,
                      shadowColor: ev.color,
                    },
                  ]}
                />
                <View
                  style={{
                    flex: 1,
                    width: 2,
                    minHeight: 22,
                    backgroundColor: i === events.length - 1 ? 'transparent' : t.border,
                  }}
                />
              </View>
              <View style={styles.event}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyMedium">{ev.label}</Text>
                  {!!ev.sub && (
                    <Text variant="secondary" muted>
                      {ev.sub}
                    </Text>
                  )}
                </View>
                {!!ev.time && (
                  <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                    {ev.time}
                  </Text>
                )}
              </View>
            </View>
          ))}
          <Text variant="caption" muted>
            {tr('email.timelineNote')}
          </Text>
        </View>

        <View style={{ gap: 10 }}>
          <Text variant="section">{tr('email.preview')}</Text>
          <Card style={{ padding: 16, gap: 12 }}>
            {full ? (
              <Text variant="secondary" muted={!preview} sensitive={!!preview} numberOfLines={6}>
                {preview || tr('email.noContent')}
              </Text>
            ) : (
              // The preview shows up to 6 lines (each 10px bone plus margins is a 17px line), and most
              // emails have HTML, so the "Ver renderizado" button is held too.
              <Pulse style={{ gap: 12 }}>
                <View>
                  {[92, 84, 88, 90, 86, 56].map((w) => (
                    <Bone key={w} w={`${w}%`} h={10} style={{ marginVertical: 3.5 }} />
                  ))}
                </View>
                <Bone w={128} h={36} r={10} style={{ alignSelf: 'flex-end' }} />
              </Pulse>
            )}
            {!!e.html && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/email/rendered',
                    params: { id: e.id },
                  })
                }
                style={({ pressed }) => [
                  styles.smallButton,
                  {
                    borderColor: t.border,
                    backgroundColor: pressed ? t.fill : t.surface,
                  },
                ]}>
                <Text variant="secondary" style={{ fontFamily: fonts.medium }}>
                  {tr('email.viewRendered')}
                </Text>
              </Pressable>
            )}
          </Card>
        </View>

        {!!attachments.data?.length && (
          <View style={{ gap: 10 }}>
            <Text variant="section">{tr('email.attachments', { count: attachments.data.length })}</Text>
            <Card style={{ paddingHorizontal: 16 }}>
              {attachments.data.map((a, n) => (
                <Pressable
                  key={a.id}
                  accessibilityRole="link"
                  onPress={() => {
                    track('link_opened', { target: 'attachment' });
                    WebBrowser.openBrowserAsync(a.download_url);
                  }}
                  style={[
                    styles.attachment,
                    n < attachments.data!.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderColor: t.divider,
                    },
                  ]}>
                  <Paperclip size={16} color={t.muted} strokeWidth={2} />
                  <Text sensitive style={{ flex: 1 }} numberOfLines={1}>
                    {a.filename}
                  </Text>
                  <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                    {formatSize(a.size)}
                  </Text>
                </Pressable>
              ))}
            </Card>
          </View>
        )}

        <View style={styles.links}>
          {scheduled && (
            <Pressable accessibilityRole="button" onPress={onReschedule} style={styles.link}>
              <Text>{reschedule.isPending ? '…' : tr('email.reschedule')}</Text>
            </Pressable>
          )}
          {full && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/email/json', params: { id: e.id } })}
              style={styles.link}>
              <Text>{tr('email.json')}</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <View
        style={[
          styles.actions,
          {
            paddingBottom: insets.bottom + 12,
            borderColor: t.border,
            backgroundColor: t.surface,
          },
        ]}>
        <ActionButton
          label={tr('email.share')}
          icon={<Link2 size={18} color={t.text} strokeWidth={2} />}
          busy={share.isPending}
          onPress={onShare}
        />
        {scheduled ? (
          <ActionButton label={tr('email.cancel')} danger busy={cancel.isPending} onPress={onCancel} />
        ) : (
          <ActionButton
            label={tr('email.resend')}
            primary
            disabled={!full}
            busy={resend.isPending}
            onPress={() => onResend(e)}
          />
        )}
      </View>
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

function ActionButton({
  label,
  icon,
  primary,
  danger,
  disabled,
  busy,
  onPress,
}: {
  label: string;
  icon?: ReactNode;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const { t } = useTheme();
  const fg = primary ? t.priFg : danger ? t.warn : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        primary
          ? { backgroundColor: t.priBg }
          : {
              backgroundColor: t.surface,
              borderColor: t.border,
              borderWidth: 1,
            },
        (pressed || disabled) && { opacity: 0.6 },
      ]}>
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon}
          <Text style={{ fontFamily: primary ? fonts.semibold : fonts.medium }} color={fg} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const formatSize = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`;

const styles = StyleSheet.create({
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
  topBar: {
    paddingHorizontal: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24, gap: 20 },
  pill: {
    alignSelf: 'flex-start',
    borderRadius: radius.chip,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  field: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-end',
    flexShrink: 1,
  },
  tag: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  node: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    shadowOpacity: 1,
    shadowRadius: 0.5,
    shadowOffset: { width: 0, height: 0 },
  },
  event: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 16,
    marginTop: -3,
  },
  smallButton: {
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  action: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.button,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
});
