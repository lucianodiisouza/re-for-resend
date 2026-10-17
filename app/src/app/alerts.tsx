import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AlertPrefs, Subscription } from '@/api/relay';
import { Chips, Title } from '@/components/controls';
import { Field } from '@/components/form';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Button } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { Bone, Pulse, SkeletonList } from '@/components/skeleton';
import {
  ALERT_EVENTS,
  AlertsError,
  pushAvailable,
  useAlerts,
  useDisableAlerts,
  useEnableAlerts,
  useEraseRelayData,
  useTestAlert,
  useUpdatePrefs,
} from '@/features/alerts';
import { fallbackPrice, hasPro, usePro } from '@/features/pro';
import { useTeam } from '@/features/team';
import { guard } from '@/lib/biometric';
import { RELAY_URL } from '@/lib/config';
import { formatAgo, formatNumber, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { track } from '@/lib/analytics';

const relayHost = RELAY_URL.replace(/^https?:\/\//, '');
const THRESHOLDS = ['off', '1', '2', '5', '10'] as const;
// Minutes per push of each kind; "0" is the relay's default burst window (15 s, mixed summary).
const GROUPING = ['0', '1', '5', '15'] as const;
const SHIFTS = ['off', '8', '12', '24'] as const;
const groupingMinutes = (p: AlertPrefs) => (p.grouping?.byKind ? Math.round(p.grouping.window / 60) : 0);

export default function Alerts() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const team = useTeam();
  const q = useAlerts();
  const enable = useEnableAlerts();
  const s = q.data;

  const turnOn = () =>
    enable.mutate(
      { label: team.name, prefs: s && 'sub' in s && s.sub ? s.sub.prefs : undefined },
      {
        onError: (e) => {
          if (e instanceof AlertsError && e.code === 'denied') return; // the denied state explains it
          Alert.alert(tr('alerts.enableError'), e instanceof AlertsError ? tr(`alerts.error.${e.code}`) : e.message);
        },
      },
    );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <PullRefresh onRefresh={() => q.refetch()} />
        }>
        <Title title={tr('alerts.title')} subtitle={tr('alerts.via', { host: relayHost })} />

        {q.isPending ? (
          <SettingsSkeleton />
        ) : q.isError ? (
          <View style={{ gap: 12, alignItems: 'flex-start' }}>
            <Text muted>{tr('alerts.relayDown')}</Text>
            <Button label={tr('emails.retry')} kind="secondary" onPress={() => q.refetch()} />
          </View>
        ) : s?.kind === 'off' ? (
          <View style={{ gap: 16 }}>
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text variant="bodyMedium">{tr('alerts.pitch')}</Text>
              <Text variant="secondary" muted style={{ lineHeight: 19 }}>
                {tr('alerts.how')}
              </Text>
            </View>
            {!pushAvailable() && (
              <Text variant="secondary" color={t.warn}>
                {tr('alerts.error.no_project')}
              </Text>
            )}
            <View style={{ flexDirection: 'row' }}>
              {enable.isPending ? (
                <ActivityIndicator color={t.muted} />
              ) : (
                <Button label={tr('alerts.enable')} onPress={turnOn} />
              )}
            </View>
          </View>
        ) : s?.kind === 'denied' ? (
          <View style={{ gap: 16 }}>
            <Banner tone="warn" title={tr('alerts.deniedTitle')} body={tr('alerts.deniedBody')} />
            <View style={{ flexDirection: 'row' }}>
              <Button
                label={tr('alerts.openSettings')}
                onPress={() => {
                  track('link_opened', { target: 'os_settings' });
                  Linking.openSettings();
                }}
              />
            </View>
            {s.sub && <Settings sub={s.sub} muted />}
          </View>
        ) : s?.kind === 'repair' ? (
          <View style={{ gap: 16 }}>
            <Banner tone="warn" title={tr('alerts.repairTitle')} body={tr('alerts.repairBody')} />
            <View style={{ flexDirection: 'row' }}>
              {enable.isPending ? (
                <ActivityIndicator color={t.muted} />
              ) : (
                <Button label={tr('alerts.reconnect')} onPress={turnOn} />
              )}
            </View>
            <Settings sub={s.sub} muted />
          </View>
        ) : s?.kind === 'on' ? (
          <Settings sub={s.sub} />
        ) : null}
      </ScrollView>
    </View>
  );
}

// Shaped like the connected state (status card, then the event switches), the usual landing.
function SettingsSkeleton() {
  const { t } = useTheme();
  const stat = (
    <View style={{ flex: 1, gap: 6 }}>
      <Bone w="60%" h={10} />
      <Bone w={56} h={22} />
    </View>
  );
  return (
    <Pulse style={{ gap: 20 }}>
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.between}>
          <Bone w="40%" h={14} />
          <Bone w="25%" h={10} />
        </View>
        <View style={styles.stats}>
          {stat}
          {stat}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Bone w={90} h={10} />
        <SkeletonList rows={ALERT_EVENTS.length} flush still />
      </View>
    </Pulse>
  );
}

function Banner({ title, body, tone }: { title: string; body: string; tone: 'warn' }) {
  const { t } = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: tone === 'warn' ? t.warnBg : t.fill }]}>
      <Text variant="bodyMedium" color={t.warn}>
        {title}
      </Text>
      <Text variant="secondary" style={{ lineHeight: 19 }}>
        {body}
      </Text>
    </View>
  );
}

// An on-call shift of N hours from `from`. The chip shows as chosen while the screen that set it is open.
function shiftEnd(hours: number, from: number) {
  return from + hours * 3_600_000;
}

// Times step by 30 minutes, which is how people set quiet hours.
function shift(hhmm: string, minutes: number) {
  const total = (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) + minutes + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function Settings({ sub, muted }: { sub: Subscription; muted?: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const update = useUpdatePrefs();
  const test = useTestAlert();
  const disable = useDisableAlerts();
  const erase = useEraseRelayData();
  const p = sub.prefs;
  const [vips, setVips] = useState(p.dnd.vips.join(', '));
  const unlocked = hasPro(usePro());

  const save = (next: AlertPrefs) =>
    update.mutate({ id: sub.id, prefs: next }, { onError: () => Alert.alert(tr('alerts.saveError')) });
  const setDnd = (patch: Partial<AlertPrefs['dnd']>) => save({ ...p, dnd: { ...p.dnd, ...patch } });
  const onCall = p.onCall ?? { enabled: false, until: null };
  const setOnCall = (patch: Partial<NonNullable<AlertPrefs['onCall']>>) =>
    save({ ...p, onCall: { ...onCall, ...patch } });
  // When the screen opened: a shift that had already ended reads as off.
  const [now] = useState(() => Date.now());
  const onCallLive = onCall.enabled && (!onCall.until || Date.parse(onCall.until) > now);

  const switchProps = (on: boolean) => ({
    value: on,
    trackColor: { true: t.priBg, false: t.fill },
    thumbColor: on ? t.priFg : t.surface,
    ios_backgroundColor: t.fill,
  });

  const confirmDisable = () =>
    Alert.alert(tr('alerts.disableTitle'), tr('alerts.disableBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('alerts.disable'),
        style: 'destructive',
        onPress: async () => (await guard(tr('lock.confirm'))) && disable.mutate(sub),
      },
    ]);

  const confirmErase = () =>
    Alert.alert(tr('alerts.eraseTitle'), tr('alerts.eraseBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('alerts.erase'),
        style: 'destructive',
        onPress: async () => (await guard(tr('lock.confirm'))) && erase.mutate(),
      },
    ]);

  return (
    <View style={{ gap: 20, opacity: muted ? 0.6 : 1 }}>
      {!muted && (
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={styles.between}>
            <View style={styles.status}>
              <View style={[styles.dot, { backgroundColor: t.ok }]} />
              <Text variant="bodyMedium">{tr('alerts.connected')}</Text>
            </View>
            <Text variant="caption" muted>
              {sub.lastEventAt
                ? tr('alerts.lastEvent', { when: formatAgo(Date.parse(sub.lastEventAt)) })
                : tr('alerts.noEvents')}
            </Text>
          </View>
          <View style={styles.stats}>
            <Stat label={tr('alerts.receivedToday')} value={sub.today.received} />
            <Stat label={tr('alerts.deliveredToday')} value={sub.today.delivered} />
          </View>
        </View>
      )}

      <Group title={tr('alerts.events')}>
        {ALERT_EVENTS.map((e, n) => (
          <View
            key={e}
            style={[
              styles.toggleRow,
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
              {...switchProps(!!p.events[e])}
              onValueChange={(v) => save({ ...p, events: { ...p.events, [e]: v } })}
            />
          </View>
        ))}
      </Group>

      {unlocked ? (
        <>
          {sub.rulesActive === false && (
            <Text variant="caption" muted>
              {tr('alerts.rulesPaused')}
            </Text>
          )}
          <View style={{ gap: 8 }}>
            <Text variant="section">{tr('alerts.threshold')}</Text>
            <Chips
              value={p.bounceThreshold == null ? 'off' : String(p.bounceThreshold)}
              onChange={(v) => save({ ...p, bounceThreshold: v === 'off' ? null : Number(v) })}
              options={THRESHOLDS.map((v) => ({ value: v, label: v === 'off' ? tr('alerts.off') : `${v}%` }))}
            />
            <Text variant="caption" muted>
              {tr('alerts.thresholdHint')}
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <Text variant="section">{tr('alerts.dnd')}</Text>
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.between}>
                <Text>{tr('alerts.dndOn')}</Text>
                <Switch
                  accessibilityLabel={tr('alerts.dndOn')}
                  {...switchProps(p.dnd.enabled)}
                  onValueChange={(v) => setDnd({ enabled: v })}
                />
              </View>
              {p.dnd.enabled && (
                <>
                  <TimeRow label={tr('alerts.from')} value={p.dnd.start} onChange={(v) => setDnd({ start: v })} />
                  <TimeRow label={tr('alerts.until')} value={p.dnd.end} onChange={(v) => setDnd({ end: v })} />
                  <View style={styles.days}>
                    {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                      const on = p.dnd.days.includes(d);
                      return (
                        <Pressable
                          key={d}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: on }}
                          accessibilityLabel={tr(`alerts.dayLong.${d}`)}
                          onPress={() =>
                            setDnd({ days: on ? p.dnd.days.filter((x) => x !== d) : [...p.dnd.days, d].sort() })
                          }
                          style={[
                            styles.day,
                            { backgroundColor: on ? t.selBg : t.bg, borderColor: on ? t.selBg : t.border },
                          ]}>
                          <Text variant="secondary" color={on ? t.selFg : t.text}>
                            {tr(`alerts.day.${d}`)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={styles.between}>
                    <Text style={{ flex: 1 }}>{tr('alerts.bypass')}</Text>
                    <Switch
                      accessibilityLabel={tr('alerts.bypass')}
                      {...switchProps(p.dnd.bypassThreshold)}
                      onValueChange={(v) => setDnd({ bypassThreshold: v })}
                    />
                  </View>
                  <Field
                    label={tr('alerts.vips')}
                    hint={tr('alerts.vipsHint')}
                    value={vips}
                    onChangeText={setVips}
                    onEndEditing={() =>
                      setDnd({
                        vips: vips
                          .split(/[,;\s]+/)
                          .map((v) => v.trim().toLowerCase())
                          .filter((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)),
                      })
                    }
                    placeholder="ana@empresa.com"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                  />
                  <Text variant="caption" muted>
                    {tr('alerts.digest', { time: p.dnd.end })}
                  </Text>
                </>
              )}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text variant="section">{tr('alerts.grouping')}</Text>
            <Chips
              value={String(groupingMinutes(p))}
              onChange={(v) =>
                save({
                  ...p,
                  grouping: v === '0' ? { window: 15, byKind: false } : { window: Number(v) * 60, byKind: true },
                })
              }
              options={GROUPING.map((v) => ({
                value: v,
                label: v === '0' ? tr('alerts.groupingOff') : tr('alerts.minutes', { count: Number(v) }),
              }))}
            />
            <Text variant="caption" muted>
              {groupingMinutes(p) > 0
                ? tr('alerts.groupingHint', { count: groupingMinutes(p) })
                : tr('alerts.groupingOffHint')}
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <Text variant="section">{tr('alerts.oncall')}</Text>
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={styles.between}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>{tr('alerts.oncallOn')}</Text>
                  <Text variant="caption" muted>
                    {onCallLive && onCall.until
                      ? tr('alerts.oncallUntil', { time: formatTime(Date.parse(onCall.until)) })
                      : tr('alerts.oncallSub')}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel={tr('alerts.oncallOn')}
                  {...switchProps(onCallLive)}
                  onValueChange={(v) => setOnCall({ enabled: v, until: null })}
                />
              </View>
              {onCallLive && (
                <>
                  <View style={{ gap: 8 }}>
                    <Text variant="secondary" muted>
                      {tr('alerts.oncallShift')}
                    </Text>
                    <Chips
                      value={
                        onCall.until
                          ? (SHIFTS.find(
                              (h) =>
                                h !== 'off' &&
                                Math.abs(shiftEnd(Number(h), now) - Date.parse(onCall.until!)) < 5 * 60_000,
                            ) ?? 'custom')
                          : 'off'
                      }
                      onChange={(v) =>
                        setOnCall({
                          until: v === 'off' ? null : new Date(shiftEnd(Number(v), Date.now())).toISOString(),
                        })
                      }
                      options={SHIFTS.map((v) => ({
                        value: v,
                        label: v === 'off' ? tr('alerts.oncallManual') : tr('alerts.hours', { count: Number(v) }),
                      }))}
                    />
                  </View>
                  <Text variant="caption" muted>
                    {tr('alerts.oncallHint')}
                  </Text>
                </>
              )}
            </View>
          </View>
        </>
      ) : (
        <LockedRules prefs={p} />
      )}

      {!muted && (
        <View style={{ flexDirection: 'row' }}>
          <Button
            label={test.isPending ? tr('alerts.testing') : tr('alerts.test')}
            kind="secondary"
            onPress={() =>
              test.mutate(undefined, {
                onSuccess: () => toast(tr('alerts.testSent')),
                onError: (e) => Alert.alert(tr('alerts.testError'), e.message),
              })
            }
          />
        </View>
      )}

      <Group title={tr('alerts.relay')}>
        <Row label={tr('alerts.keeps')} meta={tr('alerts.keepsValue')} />
        <Row label={tr('alerts.never')} meta={tr('alerts.neverValue')} last />
      </Group>

      <View style={{ gap: 10 }}>
        <Pressable accessibilityRole="button" onPress={confirmDisable} hitSlop={6} style={styles.link}>
          <Text color={t.warn}>{tr('alerts.disable')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={confirmErase} hitSlop={6} style={styles.link}>
          <Text color={t.warn}>{tr('alerts.erase')}</Text>
        </Pressable>
        <Text variant="caption" muted>
          {tr('alerts.eraseHint')}
        </Text>
      </View>
    </View>
  );
}

// Free plan: the rules stay visible with their saved values, locked behind Pro (reference: lt-ProLocked).
function LockedRules({ prefs: p }: { prefs: AlertPrefs }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const threshold = p.bounceThreshold;
  const dnd = p.dnd.enabled;
  const grouping = groupingMinutes(p);
  const onCall = !!p.onCall?.enabled;
  const rows = [
    { label: tr('alerts.threshold'), value: threshold != null ? `${threshold}%` : tr('alerts.off') },
    { label: tr('alerts.dnd'), value: dnd ? `${p.dnd.start}–${p.dnd.end}` : tr('alerts.off') },
    { label: tr('alerts.grouping'), value: grouping ? tr('alerts.minutes', { count: grouping }) : tr('alerts.off') },
    { label: tr('alerts.oncall'), value: onCall ? tr('alerts.on') : tr('alerts.off') },
  ];
  return (
    <View style={{ gap: 8 }}>
      <Text variant="section">{tr('alerts.rules')}</Text>
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        {rows.map((r) => (
          <View key={r.label} style={styles.between}>
            <View style={styles.status}>
              <Lock size={14} color={t.muted} strokeWidth={2} />
              <Text muted>{r.label}</Text>
            </View>
            <Text variant="secondary" muted style={{ fontFamily: fonts.mono }}>
              {r.value}
            </Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row' }}>
          <Button label={tr('alerts.unlock', { price: fallbackPrice().now })} onPress={() => router.push('/paywall')} />
        </View>
        <Text variant="caption" muted>
          {tr('alerts.freeNote')}
        </Text>
      </View>
    </View>
  );
}

function TimeRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { t } = useTheme();
  const step = (m: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${m > 0 ? '+' : '-'}30 min`}
      onPress={() => onChange(shift(value, m))}
      style={[styles.step, { borderColor: t.border }]}>
      <Text>{m > 0 ? '+' : '−'}</Text>
    </Pressable>
  );
  return (
    <View style={styles.between}>
      <Text>{label}</Text>
      <View style={styles.status}>
        {step(-30)}
        <Text style={{ fontFamily: fonts.mono, fontSize: 16, minWidth: 56, textAlign: 'center' }}>{value}</Text>
        {step(30)}
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <Text style={{ fontFamily: fonts.monoMedium, fontSize: 22 }}>{formatNumber(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  card: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 14 },
  banner: { borderRadius: radius.card, padding: 16, gap: 6 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  stats: { flexDirection: 'row', gap: 12 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  step: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  link: { minHeight: 44, justifyContent: 'center' },
});
