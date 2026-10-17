import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Field, Sheet, isEmail, splitEmails } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button } from '@/components/ui';
import { plainBody, useDeleteDraft, useDraft, useInboxes, useSaveDraft, useSendNew } from '@/features/inbox';
import { guard } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';

// New email from an inbox address, kept as a Resend draft: "Salvar" stores it, "Enviar" saves and
// sends it. Opening an existing draft (`draft` param) edits it.
export default function InboxCompose() {
  const { t } = useTheme();
  const params = useLocalSearchParams<{ inbox: string; draft?: string; to?: string }>();
  const draft = useDraft(params.inbox, params.draft);
  // An existing draft fills the form once, when it arrives; the form then owns the fields.
  if (params.draft && !draft.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={t.muted} />
      </View>
    );
  }
  const d = draft.data;
  return (
    <ComposeForm
      inboxId={params.inbox}
      draftId={params.draft}
      initial={{
        to: d ? d.to.join(', ') : (params.to ?? ''),
        subject: d?.subject ?? '',
        body: d ? plainBody(d.html ?? null, d.text ?? null) : '',
      }}
    />
  );
}

function ComposeForm({
  inboxId,
  draftId: savedId,
  initial,
}: {
  inboxId: string;
  draftId?: string;
  initial: { to: string; subject: string; body: string };
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const inboxes = useInboxes();
  const inbox = inboxes.data?.find((i) => i.id === inboxId);
  const save = useSaveDraft(inboxId);
  const send = useSendNew(inboxId);
  const del = useDeleteDraft(inboxId);
  const [draftId, setDraftId] = useState(savedId);
  const [to, setTo] = useState(initial.to);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const recipients = splitEmails(to);
  const bad = recipients.find((r) => !isEmail(r));
  const canSend = recipients.length > 0 && !bad && body.trim().length > 0;
  const input = { draftId, to: recipients, subject: subject.trim(), text: body.trim() };

  const onSend = () =>
    send.mutate(input, {
      onSuccess: () => {
        router.back();
        toast(tr('toast.sent'));
      },
      onError: (e) => Alert.alert(tr('compose.error'), e.message),
    });

  const onSave = () =>
    save.mutate(input, {
      onSuccess: (id) => {
        setDraftId(id);
        router.back();
        toast(tr('toast.draftSaved'));
      },
      onError: (e) => Alert.alert(tr('mail.saveError'), e.message),
    });

  const onDiscard = () =>
    Alert.alert(tr('mail.discardTitle'), undefined, [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('mail.discard'),
        style: 'destructive',
        onPress: async () => {
          if (!draftId) return router.back();
          if (await guard(tr('lock.confirm'))) del.mutate(draftId, { onSuccess: () => router.back() });
        },
      },
    ]);

  return (
    <Sheet
      title={draftId ? tr('mail.draftTitle') : tr('compose.title')}
      action={tr('compose.send')}
      canAct={canSend}
      busy={send.isPending}
      onAction={onSend}
      footer={
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Button
            label={save.isPending ? '…' : tr('mail.saveDraft')}
            kind="secondary"
            onPress={() => !save.isPending && onSave()}
          />
          <Pressable
            accessibilityRole="button"
            onPress={onDiscard}
            hitSlop={8}
            style={{ paddingHorizontal: 8, minHeight: 44, justifyContent: 'center' }}>
            <Text color={t.warn}>{tr('mail.discard')}</Text>
          </Pressable>
        </View>
      }>
      {!!inbox && (
        <Text variant="secondary" muted>
          {tr('mail.from', { address: inbox.email_address })}
        </Text>
      )}
      <Field
        label={tr('compose.to')}
        value={to}
        onChangeText={setTo}
        placeholder="ana@empresa.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoFocus={!savedId && !initial.to}
        error={bad ? tr('compose.invalidEmail', { email: bad }) : null}
      />
      <Field label={tr('compose.subject')} value={subject} onChangeText={setSubject} />
      <Field label={tr('compose.message')} value={body} onChangeText={setBody} multiline />
    </Sheet>
  );
}
