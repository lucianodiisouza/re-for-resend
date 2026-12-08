import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, View } from 'react-native';

import { Field, Sheet, isEmail, splitEmails } from '@/components/form';
import { Bone, Pulse, SkeletonField } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button } from '@/components/ui';
import { useLocalDraft } from '@/features/local-drafts';
import { plainBody, useDeleteDraft, useDraft, useInboxes, useSaveDraft, useSendNew } from '@/features/inbox';
import { guard } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

// New email from an inbox address, kept as a Resend draft: "Salvar" stores it, "Enviar" saves and
// sends it. Opening an existing draft (`draft` param) edits it.
export default function InboxCompose() {
  const params = useLocalSearchParams<{ inbox: string; draft?: string; to?: string }>();
  const draft = useDraft(params.inbox, params.draft);
  // An existing draft fills the form once, when it arrives; the form then owns the fields.
  if (params.draft && !draft.data) return <DraftSkeleton />;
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

// The draft's form while it loads: same sheet, fields shaped like the ones coming.
function DraftSkeleton() {
  const { t: tr } = useTranslation();
  return (
    <Sheet
      title={tr('mail.draftTitle')}
      action={tr('compose.send')}
      canAct={false}
      footer={<Bone w={150} h={52} r={radius.button} />}>
      <Pulse style={{ gap: 20 }}>
        <Bone w="60%" h={10} style={{ marginVertical: 3 }} />
        <SkeletonField />
        <SkeletonField />
        <SkeletonField h={140} />
      </Pulse>
    </Sheet>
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
  // Typing is kept on the device between saves, so closing without "Salvar" loses nothing.
  const local = useLocalDraft(
    `inbox.${inboxId}.${savedId ?? 'new'}`,
    initial,
    (d) => !d.to.trim() && !d.subject.trim() && !d.body.trim(),
    !savedId && !!initial.to,
  );
  const { to, subject, body } = local.value;
  const setTo = (v: string) => local.set((d) => ({ ...d, to: v }));
  const setSubject = (v: string) => local.set((d) => ({ ...d, subject: v }));
  const setBody = (v: string) => local.set((d) => ({ ...d, body: v }));
  const recipients = splitEmails(to);
  const bad = recipients.find((r) => !isEmail(r));
  const canSend = recipients.length > 0 && !bad && body.trim().length > 0;
  const input = { draftId, to: recipients, subject: subject.trim(), text: body.trim() };

  const onSend = () =>
    send.mutate(input, {
      onSuccess: () => {
        local.clear();
        router.back();
        toast(tr('toast.sent'));
      },
      onError: (e) => Alert.alert(tr('compose.error'), e.message),
    });

  const onSave = () =>
    save.mutate(input, {
      onSuccess: (id) => {
        local.clear();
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
          if (!draftId) {
            local.clear();
            return router.back();
          }
          if (await guard(tr('lock.confirm')))
            del.mutate(draftId, {
              onSuccess: () => {
                local.clear();
                router.back();
              },
            });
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
        <Text variant="secondary" sensitive muted>
          {tr('mail.from', { address: inbox.email_address })}
        </Text>
      )}
      <Field
        label={tr('compose.to')}
        value={to}
        onChangeText={setTo}
        placeholder={tr('common.ph.email')}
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
