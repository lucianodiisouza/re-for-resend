import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { useAuth } from '@/auth/auth';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button, Segmented } from '@/components/ui';
import { devSetTrialStart, usePro } from '@/features/pro';
import { languages, useLang, useLangPref } from '@/i18n';
import { APP_ICONS, useAppIcon } from '@/lib/app-icon';
import { FEEDBACK_URL } from '@/lib/config';
import { restorePro, StoreError } from '@/lib/store';
import { authenticate, canUseBiometrics, setLockPref, useLockPref, type LockPref } from '@/lib/biometric';
import { setPrivacy, usePrivacy } from '@/lib/privacy';
import { useTheme, type ThemePref } from '@/theme/theme';
import { analyticsStore, setAnalyticsEnabled, track } from '@/lib/analytics';

export default function Settings() {
  const { t, pref, setPref } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const lang = useLang();
  const langPref = useLangPref();
  const { signOut, teams } = useAuth();
  const many = teams.length > 1;
  const appIcon = useAppIcon();
  const icon = APP_ICONS.find((i) => i.key === appIcon);
  const iconName = icon && `${icon.key} · ${icon.name}`;

  const confirmSignOut = () =>
    Alert.alert(
      tr(many ? 'settings.signOutTeamTitle' : 'settings.signOutTitle'),
      tr(many ? 'settings.signOutTeamBody' : 'settings.signOutBody'),
      [
        { text: tr('settings.cancel'), style: 'cancel' },
        { text: tr('settings.signOut'), style: 'destructive', onPress: signOut },
      ],
    );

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

        <Group title={tr('settings.general')}>
          <Row
            label={tr('settings.language')}
            meta={langPref === 'system' ? tr('language.system') : languages.find((l) => l.code === lang)?.label}
            onPress={() => router.push('/language')}
          />
          <Row label={tr('appIcon.title')} meta={iconName} onPress={() => router.push('/app-icon')} last />
        </Group>

        <Group title={tr('settings.security')}>
          <LockRow pref="lock.open" label={tr('settings.lockOpen')} />
          <LockRow pref="lock.destructive" label={tr('settings.lockDestructive')} last />
        </Group>

        <Group title={tr('settings.privacy')}>
          <PrivacyRow />
          <AnalyticsRow />
        </Group>
        <Text variant="secondary" muted style={styles.note}>
          {`${tr('settings.privacySub')}\n${tr('settings.analyticsSub')}`}
        </Text>

        <Group title={tr('settings.account')}>
          <Row label={tr('settings.teams')} meta={String(teams.length)} mono onPress={() => router.push('/teams')} />
          <Row
            label={tr('settings.notifications')}
            meta={tr('more.item.alerts')}
            onPress={() => router.push('/alerts')}
          />
          <Row label={tr('settings.relay')} onPress={() => router.push('/relay')} />
          <Row label={tr('settings.access')} onPress={() => router.push('/access')} last />
        </Group>

        <ProGroup />

        <Group title={tr('settings.about')}>
          <Row label={tr('settings.version')} meta={Constants.expoConfig?.version ?? '—'} mono />
          <Row
            label={tr('about.feedback')}
            onPress={() => {
              track('link_opened', { target: 'feedback' });
              WebBrowser.openBrowserAsync(FEEDBACK_URL);
            }}
          />
          <Row label={tr('settings.aboutApp')} onPress={() => router.push('/about')} last />
        </Group>

        <View style={{ flexDirection: 'row' }}>
          <Button
            label={tr(many ? 'settings.signOutTeam' : 'settings.signOut')}
            kind="secondary"
            onPress={confirmSignOut}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  note: { marginTop: -12, paddingHorizontal: 4, lineHeight: 18 },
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

// Product analytics (PostHog and Google Analytics), never with email data. Off stops both at once.
// Blurs addresses, names, subjects and domains for screenshots (lib/privacy). Also on the eye in the Visão geral.
function PrivacyRow() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const on = usePrivacy();
  return (
    <Row
      label={tr('privacy.toggle')}
      right={
        <Switch
          accessibilityLabel={tr('privacy.toggle')}
          value={on}
          onValueChange={setPrivacy}
          trackColor={{ true: t.priBg, false: t.fill }}
          thumbColor={on ? t.priFg : t.surface}
          ios_backgroundColor={t.fill}
        />
      }
    />
  );
}

function AnalyticsRow() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const on = useSyncExternalStore(analyticsStore.subscribe, analyticsStore.get);
  return (
    <Row
      label={tr('settings.analytics')}
      last
      right={
        <Switch
          accessibilityLabel={tr('settings.analytics')}
          value={on}
          onValueChange={setAnalyticsEnabled}
          trackColor={{ true: t.priBg, false: t.fill }}
          thumbColor={on ? t.priFg : t.surface}
          ios_backgroundColor={t.fill}
        />
      }
    />
  );
}

function ProGroup() {
  const { t: tr } = useTranslation();
  const pro = usePro();
  const status =
    pro.kind === 'pro'
      ? tr('settings.proOwned')
      : pro.kind === 'trial'
        ? tr('pro.trialTag', { count: pro.daysLeft })
        : pro.kind === 'free'
          ? tr('settings.proFree')
          : '—';

  const restore = async () => {
    try {
      if (await restorePro()) toast(tr('settings.restored'));
      else Alert.alert(tr('paywall.nothingToRestore'));
    } catch (e) {
      Alert.alert(
        e instanceof StoreError && e.code === 'unavailable'
          ? tr('paywall.unavailable')
          : e instanceof StoreError && e.code === 'rejected'
            ? tr('paywall.rejected')
            : tr('paywall.error'),
      );
    }
  };

  return (
    <Group title={tr('settings.plan')}>
      <Row label="re: Pro" meta={status} onPress={() => router.push('/paywall')} />
      <Row label={tr('paywall.restore')} onPress={restore} last={!__DEV__} />
      {__DEV__ && (
        <>
          <Row label="Dev: teste no 1º dia" onPress={() => devSetTrialStart(0)} />
          <Row label="Dev: último dia do teste" onPress={() => devSetTrialStart(6.5)} />
          <Row label="Dev: teste acabou" onPress={() => devSetTrialStart(8)} />
          <Row label="Dev: plano do relay" onPress={() => devSetTrialStart(null)} />
          <Row label="Dev: toast" onPress={() => toast(tr('common.copied'))} />
          <Row
            label="Dev: toast de erro"
            onPress={() =>
              toast(tr('email.resendError'), { kind: 'warn', mono: '422', action: { label: 'OK', onPress: () => {} } })
            }
            last
          />
        </>
      )}
    </Group>
  );
}
