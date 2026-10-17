import { router } from 'expo-router';
import { ChevronRight, Globe, Inbox, Send, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AlertPrefs } from '@/api/relay';
import { Pill } from '@/components/controls';
import { Group } from '@/components/list';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import {
  ALERT_EVENTS,
  defaultPrefs,
  saveDraftPrefs,
  useAlerts,
  useEnableAlerts,
  useUpdatePrefs,
} from '@/features/alerts';
import { noAccess, useInboxes } from '@/features/inbox';
import { useDomains, useOverview } from '@/features/overview';
import { ONBOARDING_KEY } from '@/features/onboarding';
import { track } from '@/lib/analytics';
import { fallbackPrice, TRIAL_DAYS, usePro } from '@/features/pro';
import { useTeam } from '@/features/team';
import { formatDay, formatNumber } from '@/lib/format';
import { prefs as kv } from '@/lib/storage';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// First run after sign-in: what we found, push, which alerts, and the Pro trial. No paywall here.
export default function Onboarding() {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const next = () => {
    track('onboarding_step_done', { step });
    setStep(step + 1);
  };
  const done = () => {
    track('onboarding_completed', { step });
    kv.set(ONBOARDING_KEY, '1');
    router.replace('/');
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 12 }}>
      <View style={styles.progress}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.seg, { backgroundColor: i <= step ? t.text : t.fill }]} />
        ))}
        <Text variant="caption" muted style={{ fontFamily: fonts.mono, marginLeft: 8 }}>
          {step + 1}/4
        </Text>
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        {step === 0 && <Found onNext={next} />}
        {step === 1 && <Push onNext={next} />}
        {step === 2 && <Events onNext={next} />}
        {step === 3 && <Ready onDone={done} />}
      </ScrollView>
    </View>
  );
}

function Found({ onNext }: { onNext: () => void }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const team = useTeam();
  const domains = useDomains();
  const week = useOverview('7d');
  const inboxes = useInboxes();
  const list = domains.data ?? [];
  const verified = list.filter((d) => d.status === 'verified').length;
  const pending = list.filter((d) => d.status !== 'verified');

  const rows: { icon: LucideIcon; label: string; sub: string; value: string; sensitive?: boolean }[] = [
    {
      icon: Globe,
      label: tr('onboarding.domains'),
      sub: tr('onboarding.domainsSub', { verified, pending: pending.length }),
      value: domains.data ? String(list.length) : '—',
    },
    {
      icon: Send,
      label: tr('onboarding.sends'),
      sub: tr('onboarding.last7'),
      value: week.data ? formatNumber(week.data.sent) : '—',
    },
  ];
  if (inboxes.data && !noAccess(inboxes.error)) {
    rows.push({
      icon: Inbox,
      label: tr('onboarding.inbox'),
      sub: inboxes.data[0]?.email_address ?? tr('onboarding.noInbox'),
      sensitive: !!inboxes.data[0],
      value: String(inboxes.data.length),
    });
  }

  return (
    <>
      <View style={{ gap: 6 }}>
        <Text variant="screenTitle" sensitive accessibilityRole="header">
          {tr('onboarding.hello', { team: team.name })}
        </Text>
        <Text muted>{tr('onboarding.found')}</Text>
      </View>
      <Group>
        {rows.map((r, n) => (
          <View
            key={r.label}
            style={[
              styles.row,
              n < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
            ]}>
            <View style={[styles.rIcon, { backgroundColor: t.fill }]}>
              <r.icon size={16} color={t.text} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyMedium">{r.label}</Text>
              <Text variant="secondary" muted numberOfLines={1} sensitive={r.sensitive}>
                {r.sub}
              </Text>
            </View>
            <Text style={{ fontFamily: fonts.monoMedium, fontSize: 18 }}>{r.value}</Text>
          </View>
        ))}
      </Group>
      {pending[0] && (
        <Text variant="secondary" sensitive muted>
          {tr('onboarding.pendingNote', { name: pending[0].name })}
        </Text>
      )}
      <View style={[styles.trial, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Text variant="caption" style={{ fontFamily: fonts.monoMedium, letterSpacing: 0.6 }}>
          {tr('onboarding.trialTag', { days: TRIAL_DAYS })}
        </Text>
        <Text variant="bodyMedium">{tr('onboarding.trialTitle', { days: TRIAL_DAYS })}</Text>
        <Text variant="secondary" muted>
          {tr('onboarding.trialBody')}
        </Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Button label={tr('onboarding.continue')} onPress={onNext} />
      </View>
    </>
  );
}

function Push({ onNext }: { onNext: () => void }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const team = useTeam();
  const enable = useEnableAlerts();
  const alerts = useAlerts();
  const already = alerts.data?.kind === 'on';
  const samples = [
    { title: tr('alerts.event.email.bounced'), body: tr('onboarding.sampleBounce'), dot: t.warn },
    { title: tr('alerts.event.inbox.email.received'), body: tr('onboarding.sampleInbox'), dot: t.info },
  ];
  return (
    <>
      <Text variant="screenTitle" accessibilityRole="header">
        {tr('onboarding.pushTitle')}
      </Text>
      <View style={{ gap: 10 }}>
        {samples.map((s) => (
          <View key={s.title} style={[styles.notif, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={[styles.dot, { backgroundColor: s.dot }]} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyMedium">{s.title}</Text>
              <Text variant="secondary" muted>
                {s.body}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <Text variant="secondary" muted style={{ lineHeight: 19 }}>
        {tr('onboarding.pushNote')}
      </Text>
      {already ? (
        <View style={{ gap: 10 }}>
          <Text variant="bodyMedium" color={t.ok}>
            {tr('onboarding.pushOn')}
          </Text>
          <View style={{ flexDirection: 'row' }}>
            <Button label={tr('onboarding.continue')} onPress={onNext} />
          </View>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row' }}>
            <Button
              label={enable.isPending ? tr('alerts.testing') : tr('alerts.enable')}
              onPress={() => !enable.isPending && enable.mutate({ label: team.name }, { onSettled: onNext })}
            />
          </View>
          <Pressable accessibilityRole="button" onPress={onNext} style={styles.link}>
            <Text muted>{tr('onboarding.notNow')}</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

function Events({ onNext }: { onNext: () => void }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const alerts = useAlerts();
  const update = useUpdatePrefs();
  const sub = alerts.data && 'sub' in alerts.data ? alerts.data.sub : null;
  const [p, setP] = useState<AlertPrefs>(() => sub?.prefs ?? defaultPrefs());

  const set = (next: AlertPrefs) => {
    setP(next);
    // With alerts on, choices go to the relay right away; otherwise they wait for "Ativar".
    if (sub) update.mutate({ id: sub.id, prefs: next });
    else saveDraftPrefs(next);
  };
  const sw = (on: boolean) => ({
    value: on,
    trackColor: { true: t.priBg, false: t.fill },
    thumbColor: on ? t.priFg : t.surface,
    ios_backgroundColor: t.fill,
  });

  return (
    <>
      <View style={{ gap: 6 }}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('onboarding.eventsTitle')}
        </Text>
        <Text muted>{tr('onboarding.eventsBody')}</Text>
      </View>
      <Group>
        {ALERT_EVENTS.map((e, n) => (
          <View
            key={e}
            style={[
              styles.row,
              n < ALERT_EVENTS.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
            ]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text>{tr(`alerts.event.${e}`)}</Text>
              <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                {e}
              </Text>
            </View>
            <Switch
              accessibilityLabel={tr(`alerts.event.${e}`)}
              {...sw(!!p.events[e])}
              onValueChange={(v) => set({ ...p, events: { ...p.events, [e]: v } })}
            />
          </View>
        ))}
      </Group>
      <Group title={tr('onboarding.rulesInTrial')}>
        <View style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text>{tr('alerts.threshold')}</Text>
            <Text variant="caption" muted>
              {tr('onboarding.thresholdSub')}
            </Text>
          </View>
          <Pill label="PRO" fg={t.priFg} bg={t.priBg} />
          <Switch
            accessibilityLabel={tr('alerts.threshold')}
            {...sw(p.bounceThreshold != null)}
            onValueChange={(v) => set({ ...p, bounceThreshold: v ? 2 : null })}
          />
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text>{tr('alerts.dnd')}</Text>
            <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
              {p.dnd.start}–{p.dnd.end}
            </Text>
          </View>
          <Pill label="PRO" fg={t.priFg} bg={t.priBg} />
          <Switch
            accessibilityLabel={tr('alerts.dnd')}
            {...sw(p.dnd.enabled)}
            onValueChange={(v) => set({ ...p, dnd: { ...p.dnd, enabled: v } })}
          />
        </View>
      </Group>
      <View style={{ flexDirection: 'row' }}>
        <Button label={tr('onboarding.continue')} onPress={onNext} />
      </View>
    </>
  );
}

function Ready({ onDone }: { onDone: () => void }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const pro = usePro();
  const price = fallbackPrice();
  const daysLeft = pro.kind === 'trial' ? pro.daysLeft : TRIAL_DAYS;
  const [fallbackEnd] = useState(() => Date.now() + TRIAL_DAYS * 86_400_000);
  const endsAt = pro.kind === 'trial' ? pro.endsAt : fallbackEnd;
  const tries = ['rules', 'widgets', 'teams'];
  // The widgets have to be added from the home screen, so the tour says how.
  const openWidgets = () => {
    onDone();
    router.push('/widgets');
  };
  return (
    <>
      <View style={{ gap: 6 }}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('onboarding.readyTitle')}
        </Text>
        <Text muted>{tr('onboarding.readyBody')}</Text>
      </View>
      <View style={[styles.trial, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.days}>
          {Array.from({ length: TRIAL_DAYS }, (_, i) => (
            <View key={i} style={[styles.day, { backgroundColor: i < daysLeft ? t.hi : t.fill }]} />
          ))}
        </View>
        <Text variant="bodyMedium">{tr('onboarding.trialUntil', { date: formatDay(endsAt) })}</Text>
      </View>
      <Group title={tr('onboarding.tryPro')}>
        {tries.map((x, n) => (
          <Pressable
            key={x}
            accessibilityRole={x === 'widgets' ? 'button' : undefined}
            disabled={x !== 'widgets'}
            onPress={openWidgets}
            style={({ pressed }) => [
              styles.row,
              n < tries.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
              pressed && { opacity: 0.6 },
            ]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyMedium">{tr(`paywall.feature.${x}.title`)}</Text>
              <Text variant="secondary" muted>
                {tr(`paywall.feature.${x}.sub`)}
              </Text>
              {x === 'widgets' && (
                <Text variant="secondary" style={{ fontFamily: fonts.medium, marginTop: 2 }}>
                  {tr('onboarding.howWidgets')}
                </Text>
              )}
            </View>
            {x === 'widgets' && <ChevronRight size={16} color={t.muted} strokeWidth={2} />}
          </Pressable>
        ))}
      </Group>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row' }}>
          <Button label={tr('onboarding.open')} onPress={onDone} />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            onDone();
            router.push('/paywall');
          }}
          style={styles.link}>
          <Text variant="secondary" muted>
            {tr('onboarding.buyNow', { price: price.now })}
          </Text>
        </Pressable>
        <Text variant="caption" muted style={{ textAlign: 'center' }}>
          {tr('onboarding.noCharge')}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingBottom: 8 },
  seg: { flex: 1, height: 4, borderRadius: 2 },
  body: { paddingHorizontal: 20, paddingTop: 16, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  trial: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 8 },
  notif: { flexDirection: 'row', gap: 12, borderWidth: 1, borderRadius: radius.card, padding: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, height: 8, borderRadius: 4 },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
