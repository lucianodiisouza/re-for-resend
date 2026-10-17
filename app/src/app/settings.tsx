import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { Button, Segmented } from '@/components/ui';
import { languages, setLanguage, useLang } from '@/i18n';
import { authenticate, canUseBiometrics, setLockPref, useLockPref, type LockPref } from '@/lib/biometric';
import { useTheme, type ThemePref } from '@/theme/theme';

export default function Settings() {
  const { t, pref, setPref } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const lang = useLang();
  const { signOut } = useAuth();

  const confirmSignOut = () =>
    Alert.alert(tr('settings.signOutTitle'), tr('settings.signOutBody'), [
      { text: tr('settings.cancel'), style: 'cancel' },
      { text: tr('settings.signOut'), style: 'destructive', onPress: signOut },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('settings.title')}
        </Text>

        <View style={{ gap: 8 }}>
          <Text variant="section">{tr('settings.appearance')}</Text>
          <Segmented<ThemePref>
            stretch
            value={pref}
            onChange={setPref}
            options={(['dark', 'light', 'system'] as const).map((v) => ({
              value: v,
              label: tr(`settings.theme.${v}`),
            }))}
          />
        </View>

        <View style={{ gap: 8 }}>
          <Text variant="section">{tr('settings.language')}</Text>
          <Segmented
            stretch
            value={lang}
            onChange={setLanguage}
            options={languages.map((l) => ({ value: l.code, label: l.label }))}
          />
        </View>

        <Group title={tr('settings.security')}>
          <LockRow pref="lock.open" label={tr('settings.lockOpen')} />
          <LockRow pref="lock.destructive" label={tr('settings.lockDestructive')} last />
        </Group>

        <Group title={tr('settings.about')}>
          <Row label={tr('settings.version')} meta={Constants.expoConfig?.version ?? '—'} mono last />
        </Group>

        <View style={{ flexDirection: 'row' }}>
          <Button label={tr('settings.signOut')} kind="secondary" onPress={confirmSignOut} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
});

function LockRow({ pref, label, last }: { pref: LockPref; label: string; last?: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const on = useLockPref(pref);

  // Turning it on proves the device can authenticate, so nobody locks themselves out.
  const change = async (next: boolean) => {
    if (!next) return setLockPref(pref, false);
    if (!(await canUseBiometrics())) return Alert.alert(tr('settings.noBiometrics'));
    if (await authenticate(tr('lock.prompt'))) setLockPref(pref, true);
  };

  return (
    <Row
      label={label}
      last={last}
      right={
        <Switch
          accessibilityLabel={label}
          value={on}
          onValueChange={change}
          trackColor={{ true: t.priBg, false: t.fill }}
          thumbColor={on ? t.priFg : t.surface}
          ios_backgroundColor={t.fill}
        />
      }
    />
  );
}
