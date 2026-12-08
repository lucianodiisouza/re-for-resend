import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Bot, ChevronRight, Copy } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import type { Inbox } from '@/api/inboxes';
import { Field, isEmail, Sheet } from '@/components/form';
import { Bone, Pulse, SkeletonField } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { useCreateInbox, useDeleteInbox, useInbox, useUpdateInbox } from '@/features/inbox';
import { useDomains } from '@/features/overview';
import { guard } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Create an inbox, or with ?id= edit its names and delete it. The address can't change after creation.
export default function InboxForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const inbox = useInbox(id);
  const { t: tr } = useTranslation();
  if (!id) return <Create />;
  if (inbox.isError) {
    return (
      <Sheet title={tr('inboxes.edit')}>
        <Text muted>{tr('inbox.loadError')}</Text>
      </Sheet>
    );
  }
  // Same sheet as Edit while the inbox loads: address, then the two name fields with their hints.
  if (!inbox.data) {
    return (
      <Sheet
        title={tr('inboxes.edit')}
        action={tr('inboxes.save')}
        canAct={false}
        footer={
          <View style={styles.delete}>
            <Bone w={110} />
          </View>
        }>
        <Pulse style={{ gap: 20 }}>
          <View style={{ gap: 6 }}>
            <Bone w={72} h={10} style={{ marginVertical: 3 }} />
            <Bone w="60%" h={12} style={{ marginVertical: 3 }} />
          </View>
          {[0, 1].map((n) => (
            <View key={n} style={{ gap: 6 }}>
              <SkeletonField />
              <Bone w="70%" h={10} style={{ marginVertical: 3 }} />
            </View>
          ))}
        </Pulse>
      </Sheet>
    );
  }
  return <Edit inbox={inbox.data} />;
}

function Create() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const create = useCreateInbox();
  const domains = useDomains();
  const [address, setAddress] = useState('');
  const [name, setName] = useState('');
  const [fromName, setFromName] = useState('');
  const [forwarding, setForwarding] = useState(false);
  const addr = address.trim().toLowerCase();
  const verified = (domains.data ?? []).filter((d) => d.status === 'verified').map((d) => d.name);
  const domain = addr.split('@')[1];
  const error = !addr
    ? null
    : !isEmail(addr)
      ? tr('inboxes.invalid')
      : domains.data && !verified.includes(domain)
        ? tr('inboxes.unverified', { domain })
        : null;

  const submit = () =>
    create.mutate(
      {
        email_address: addr,
        name: name.trim() || undefined,
        from_name: fromName.trim() || undefined,
        forwarding,
      },
      {
        onSuccess: (r) => router.replace({ pathname: '/new/inbox', params: { id: r.id } }),
        onError: (e) => Alert.alert(tr('inboxes.createError'), e.message),
      },
    );

  return (
    <Sheet
      title={tr('inboxes.new')}
      action={tr('inboxes.create')}
      canAct={!!addr && !error}
      busy={create.isPending}
      onAction={submit}>
      <Field
        label={tr('inboxes.address')}
        hint={verified.length ? tr('inboxes.addressHint', { domains: verified.join(', ') }) : undefined}
        error={error}
        value={address}
        onChangeText={setAddress}
        placeholder={`${tr('common.ph.inboxLocal')}@${verified[0] ?? tr('common.ph.domainFallback')}`}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoFocus
        mono
      />
      <Names name={name} setName={setName} fromName={fromName} setFromName={setFromName} />
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.switchRow}>
          <Text style={{ flex: 1 }}>{tr('inboxes.forwarding')}</Text>
          <Switch
            accessibilityLabel={tr('inboxes.forwarding')}
            value={forwarding}
            onValueChange={setForwarding}
            trackColor={{ true: t.priBg, false: t.fill }}
            thumbColor={forwarding ? t.priFg : t.knobOff}
            ios_backgroundColor={t.fill}
          />
        </View>
      </View>
      <Text variant="caption" muted style={{ marginTop: -10, lineHeight: 17 }}>
        {tr('inboxes.forwardingHint')}
      </Text>
    </Sheet>
  );
}

function Edit({ inbox }: { inbox: Inbox }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const update = useUpdateInbox();
  const del = useDeleteInbox();
  const [name, setName] = useState(inbox.name && inbox.name !== inbox.email_address ? inbox.name : '');
  const [fromName, setFromName] = useState(inbox.from_name ?? '');
  // Clearing the internal name means "use the address", which is what the API defaults it to.
  const nextName = name.trim() || inbox.email_address;
  const nameChanged = nextName !== (inbox.name ?? inbox.email_address);
  const fromChanged = fromName.trim() !== (inbox.from_name ?? '');

  // Only the fields that changed go to the API.
  const save = () =>
    update.mutate(
      { id: inbox.id, name: nameChanged ? nextName : undefined, from_name: fromChanged ? fromName.trim() : undefined },
      {
        onSuccess: () => {
          toast(tr('inboxes.saved'));
          router.back();
        },
        onError: (e) => Alert.alert(tr('inboxes.saveError'), e.message),
      },
    );

  const confirmDelete = () =>
    Alert.alert(tr('inboxes.deleteTitle', { address: inbox.email_address }), tr('inboxes.deleteBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('inboxes.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          del.mutate(inbox.id, {
            onSuccess: () => {
              toast(tr('inboxes.deleted'));
              router.back();
            },
            onError: (e) => Alert.alert(tr('inboxes.deleteError'), e.message),
          }),
      },
    ]);

  return (
    <Sheet
      title={tr('inboxes.edit')}
      action={tr('inboxes.save')}
      canAct={nameChanged || fromChanged}
      busy={update.isPending}
      onAction={save}
      footer={
        <Pressable accessibilityRole="button" onPress={confirmDelete} disabled={del.isPending} style={styles.delete}>
          {del.isPending ? (
            <ActivityIndicator color={t.warn} />
          ) : (
            <Text style={{ fontFamily: fonts.medium }} color={t.warn}>
              {tr('inboxes.delete')}
            </Text>
          )}
        </Pressable>
      }>
      <View style={{ gap: 6 }}>
        <Text variant="section">{tr('inboxes.address')}</Text>
        <Text variant="data" selectable sensitive>
          {inbox.email_address}
        </Text>
      </View>
      <Names
        name={name}
        setName={setName}
        fromName={fromName}
        setFromName={setFromName}
        placeholder={inbox.email_address}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/inbox-agent', params: { inbox: inbox.id } })}
        style={({ pressed }) => [
          styles.card,
          styles.copyRow,
          { backgroundColor: t.surface, borderColor: t.border, minHeight: 52, paddingVertical: 10 },
          pressed && { opacity: 0.6 },
        ]}>
        <Bot size={18} color={t.text} strokeWidth={2} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium">{tr('inboxTools.agent')}</Text>
          <Text variant="caption" muted numberOfLines={2}>
            {tr('inboxTools.agentRowHint')}
          </Text>
        </View>
        <ChevronRight size={16} color={t.muted} strokeWidth={2} />
      </Pressable>
      {!!inbox.receiving_address && (
        <View style={{ gap: 6 }}>
          <Text variant="section">{tr('inboxes.receiving')}</Text>
          <View style={[styles.card, styles.copyRow, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text variant="data" sensitive selectable style={{ flex: 1 }}>
              {inbox.receiving_address}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('inboxes.copy')}
              hitSlop={8}
              onPress={async () => {
                await Clipboard.setStringAsync(inbox.receiving_address!);
                toast(tr('common.copied'));
              }}
              style={styles.copy}>
              <Copy size={16} color={t.muted} strokeWidth={2} />
            </Pressable>
          </View>
          <Text variant="caption" muted style={{ lineHeight: 17 }}>
            {tr('inboxes.receivingHint')}
          </Text>
        </View>
      )}
    </Sheet>
  );
}

function Names({
  name,
  setName,
  fromName,
  setFromName,
  placeholder,
}: {
  name: string;
  setName: (s: string) => void;
  fromName: string;
  setFromName: (s: string) => void;
  placeholder?: string;
}) {
  const { t: tr } = useTranslation();
  return (
    <>
      <Field
        label={tr('inboxes.name')}
        hint={tr('inboxes.nameHint')}
        value={name}
        onChangeText={setName}
        placeholder={placeholder ?? tr('inboxes.namePlaceholder')}
        maxLength={64}
      />
      <Field
        label={tr('inboxes.fromName')}
        hint={tr('inboxes.fromNameHint')}
        value={fromName}
        onChangeText={setFromName}
        placeholder={tr('inboxes.fromNamePlaceholder')}
        maxLength={78}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.input, paddingHorizontal: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  copyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  copy: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  delete: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
