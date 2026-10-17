import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth';
import { track } from '@/lib/analytics';
import { Pill } from '@/components/controls';
import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const LOCKED = ['overview', 'emails', 'inbox', 'domains', 'alerts', 'audience'] as const;

// Signed in with "Sending access" on Resend's consent screen (reference: lt-ScopeLimited). The token can
// only send, so the app offers sending and a way back to full access instead of screens that would 403.
export default function Limited() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const { signIn, signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  // The current grant is revoked first, so the consent screen asks again and full access can be picked.
  const upgrade = async () => {
    track('limited_upgrade_tapped');
    setBusy(true);
    await signOut();
    const err = await signIn();
    setBusy(false);
    if (err && err !== 'cancelled') Alert.alert(tr(`login.error.${err}`));
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row' }}>
          <Pill label="emails:send" fg={t.warn} bg={t.warnBg} />
        </View>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('limited.title')}
        </Text>
        <Text muted style={{ lineHeight: 22 }}>
          {tr('limited.body')}
        </Text>
      </View>

      <View style={{ gap: 10 }}>
        <Button label={busy ? '…' : tr('limited.upgrade')} onPress={() => !busy && upgrade()} />
        <Button label={tr('limited.send')} kind="secondary" onPress={() => router.push('/new/email')} />
      </View>

      <View style={{ gap: 8 }}>
        <Text variant="section">{tr('limited.needsFull')}</Text>
        <Card>
          {LOCKED.map((k, n) => (
            <View
              key={k}
              style={[
                styles.row,
                n < LOCKED.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
              ]}>
              <Lock size={14} color={t.muted} strokeWidth={2} />
              <Text muted style={{ flex: 1 }}>
                {tr(`limited.area.${k}`)}
              </Text>
            </View>
          ))}
        </Card>
      </View>

      <Pressable accessibilityRole="link" onPress={() => router.push('/access')} style={styles.link}>
        <Text variant="secondary" muted>
          {tr('limited.note')}
        </Text>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={signOut} style={styles.link}>
        <Text color={t.warn} style={{ fontFamily: fonts.medium }}>
          {tr('settings.signOut')}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, gap: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 13 },
  link: { minHeight: 44, justifyContent: 'center' },
});
