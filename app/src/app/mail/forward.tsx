import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { Field, Sheet, isEmail, splitEmails } from '@/components/form';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useForward } from '@/features/inbox';

// Forwards one message of a thread; Resend attaches the original below the optional note.
export default function Forward() {
  const { t: tr } = useTranslation();
  const params = useLocalSearchParams<{ inbox: string; thread: string; email: string; subject?: string }>();
  const forward = useForward(params.inbox, params.thread);
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const recipients = splitEmails(to);
  const bad = recipients.find((r) => !isEmail(r));

  const submit = () =>
    forward.mutate(
      { emailId: params.email, to: recipients, text: note.trim() },
      {
        onSuccess: () => {
          router.back();
          toast(tr('toast.forwarded'));
        },
        onError: (e) => Alert.alert(tr('mail.forwardError'), e.message),
      },
    );

  return (
    <Sheet
      title={tr('mail.forward')}
      action={tr('compose.send')}
      canAct={recipients.length > 0 && !bad}
      busy={forward.isPending}
      onAction={submit}>
      {!!params.subject && (
        <Text variant="secondary" sensitive muted numberOfLines={2}>
          {params.subject}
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
        autoFocus
        error={bad ? tr('compose.invalidEmail', { email: bad }) : null}
      />
      <Field
        label={tr('mail.note')}
        value={note}
        onChangeText={setNote}
        multiline
        placeholder={tr('compose.optional')}
      />
    </Sheet>
  );
}
