import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Check, Copy, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';

import type { Permission } from '@/api/resend';
import { Choice, Field, Sheet } from '@/components/form';
import { Group, Row } from '@/components/list';
import { Text } from '@/components/text';
import { Button, Segmented } from '@/components/ui';
import { useCreateApiKey, useSenderDomains } from '@/features/create';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { track } from '@/lib/analytics';

const ALL = 'all';

export default function NewApiKey() {
  const { t: tr } = useTranslation();
  const domains = useSenderDomains();
  const create = useCreateApiKey();
  const [name, setName] = useState('');
  const [perm, setPerm] = useState<Permission>('sending_access');
  const [domain, setDomain] = useState(ALL);
  // The token lives only in this screen's state: never in a route param, storage or log.
  const [created, setCreated] = useState<{ token: string; name: string; perm: Permission; domain?: string }>();

  const submit = () => {
    const domain_id = perm === 'sending_access' && domain !== ALL ? domain : undefined;
    create.mutate(
      { name: name.trim(), permission: perm, domain_id },
      {
        onSuccess: (r) =>
          setCreated({
            token: r.token,
            name: name.trim(),
            perm,
            domain: domains.list.find((d) => d.id === domain_id)?.name,
          }),
        onError: (e) => Alert.alert(tr('newKey.error'), e.message),
      },
    );
  };

  if (created) return <Created {...created} />;

  return (
    <Sheet
      title={tr('newKey.title')}
      action={tr('newKey.create')}
      canAct={name.trim().length > 0}
      busy={create.isPending}
      onAction={submit}>
      <Field
        label={tr('newKey.name')}
        hint={tr('newKey.nameHint')}
        value={name}
        onChangeText={setName}
        placeholder="ci-github-actions"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        maxLength={50}
        mono
      />
      <View style={{ gap: 6 }}>
        <Text variant="section">{tr('newKey.permission')}</Text>
        <Segmented<Permission>
          stretch
          value={perm}
          onChange={setPerm}
          options={[
            { value: 'full_access', label: tr('newKey.full') },
            { value: 'sending_access', label: tr('newKey.send') },
          ]}
        />
        <Text variant="caption" muted>
          {perm === 'full_access' ? tr('newKey.fullHint') : tr('newKey.sendHint')}
        </Text>
      </View>
      {perm === 'sending_access' && domains.list.length > 0 && (
        <Choice
          label={tr('newKey.domain')}
          value={domain}
          onChange={setDomain}
          options={[
            { value: ALL, label: tr('newKey.allDomains') },
            ...domains.list.map((d) => ({ value: d.id, label: d.name, sensitive: true })),
          ]}
        />
      )}
      <Text variant="secondary" muted>
        {tr('newKey.once')}
      </Text>
    </Sheet>
  );
}

function Created({ token, name, perm, domain }: { token: string; name: string; perm: Permission; domain?: string }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const copy = async () => {
    track('copied', { what: 'api_key' });
    await Clipboard.setStringAsync(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const rows = [
    { label: tr('newKey.name'), value: name, mono: true, sensitive: true },
    { label: tr('newKey.permission'), value: perm === 'full_access' ? tr('newKey.full') : tr('newKey.send') },
    ...(perm === 'sending_access'
      ? [{ label: tr('newKey.domain'), value: domain ?? tr('newKey.allDomains'), sensitive: !!domain }]
      : []),
  ];

  return (
    <Sheet
      title={tr('newKey.createdTitle')}
      footer={
        <View style={{ flexDirection: 'row' }}>
          <Button
            label={tr('newKey.done')}
            kind={saved ? 'primary' : 'secondary'}
            onPress={() => saved && router.back()}
          />
        </View>
      }>
      <Text muted>{tr('newKey.copyNow')}</Text>
      <View style={[styles.token, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Text selectable sensitive style={{ fontFamily: fonts.mono, fontSize: 15, lineHeight: 22 }}>
          {token}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable accessibilityRole="button" onPress={copy} style={[styles.action, { backgroundColor: t.priBg }]}>
          {copied ? (
            <Check size={18} color={t.priFg} strokeWidth={2} />
          ) : (
            <Copy size={18} color={t.priFg} strokeWidth={2} />
          )}
          <Text style={{ fontFamily: fonts.semibold }} color={t.priFg}>
            {copied ? tr('newKey.copied') : tr('newKey.copy')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => Share.share({ message: token })}
          style={[styles.action, { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1 }]}>
          <Share2 size={18} color={t.text} strokeWidth={2} />
          <Text style={{ fontFamily: fonts.medium }}>{tr('newKey.share')}</Text>
        </Pressable>
      </View>
      <Group>
        {rows.map((r, n) => (
          <Row
            key={r.label}
            label={r.label}
            meta={r.value}
            mono={r.mono}
            sensitive={r.sensitive && 'meta'}
            last={n === rows.length - 1}
          />
        ))}
      </Group>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: saved }}
        onPress={() => setSaved(!saved)}
        style={styles.check}>
        <View
          style={[
            styles.box,
            saved
              ? { backgroundColor: t.priBg, borderColor: t.priBg }
              : { backgroundColor: t.surface, borderColor: t.border },
          ]}>
          {saved && <Check size={14} color={t.priFg} strokeWidth={3} />}
        </View>
        <Text>{tr('newKey.saved')}</Text>
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  token: { borderWidth: 1, borderRadius: radius.card, padding: 16 },
  action: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
