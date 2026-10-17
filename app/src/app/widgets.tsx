import { router } from 'expo-router';
import { Info } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '@/components/controls';
import { Group, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { hasPro, usePro } from '@/features/pro';
import { formatNumber, formatPercent } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Mais > Widgets: what each widget shows and how to add it, per platform. The previews are drawings with
// sample numbers, not the widgets themselves. iOS: Métricas (small, medium, large) and the lock screen
// (targets/widget). Android: Visão geral, Precisa de atenção, Inbox (modules/re-android-widgets).

const ios = Platform.OS === 'ios';
const SAMPLE_BARS = [3, 5, 4, 7, 6, 9, 8, 6, 10, 9, 12, 11];

export default function Widgets() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const pro = usePro();
  const unlocked = hasPro(pro);
  const os = ios ? 'ios' : 'android';
  const kinds = ios ? (['metrics', 'lock', 'live'] as const) : (['overview', 'attention', 'inbox'] as const);
  const steps = tr(`widgets.${os}.steps`, { returnObjects: true }) as string[];
  const lockSteps = ios ? (tr('widgets.ios.lockSteps', { returnObjects: true }) as string[]) : [];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text variant="screenTitle" accessibilityRole="header">
              {tr('widgets.title')}
            </Text>
            <Pill label="Pro" fg={t.priFg} bg={t.priBg} />
          </View>
          <Text variant="secondary" muted style={{ lineHeight: 19 }}>
            {tr('widgets.intro')}
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.gallery}
          contentContainerStyle={styles.galleryRow}
          accessible={false}
          importantForAccessibility="no-hide-descendants">
          {ios ? (
            <>
              <SmallPreview />
              <MediumPreview />
              <LockPreview />
            </>
          ) : (
            <>
              <MediumPreview />
              <SmallPreview attention />
              <InboxPreview />
            </>
          )}
        </ScrollView>

        <Group title={tr('widgets.available')}>
          {kinds.map((k, n) => (
            <View
              key={k}
              style={[
                styles.kind,
                n < kinds.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
              ]}>
              <Text variant="bodyMedium">{tr(`widgets.kind.${k}.title`)}</Text>
              <Text variant="secondary" muted style={{ lineHeight: 18 }}>
                {tr(`widgets.kind.${k}.sub`)}
              </Text>
            </View>
          ))}
        </Group>

        <Steps title={tr('widgets.howHome')} steps={steps} />
        {lockSteps.length > 0 && <Steps title={tr('widgets.howLock')} steps={lockSteps} />}

        <View style={[styles.note, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Info size={16} color={t.muted} strokeWidth={2} style={{ marginTop: 1 }} />
          <Text variant="secondary" muted style={{ flex: 1, lineHeight: 18 }}>
            {tr(`widgets.${os}.note`)}
          </Text>
        </View>

        {!unlocked && (
          <View style={[styles.locked, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text variant="bodyMedium">{tr('widgets.lockedTitle')}</Text>
            <Text variant="secondary" muted style={{ lineHeight: 18 }}>
              {tr('widgets.lockedBody')}
            </Text>
            <View style={{ flexDirection: 'row', marginTop: 4 }}>
              <Button label={tr('widgets.seePro')} onPress={() => router.push('/paywall')} />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Steps({ title, steps }: { title: string; steps: string[] }) {
  const { t } = useTheme();
  return (
    <Group title={title}>
      {steps.map((s, n) => (
        <View
          key={s}
          style={[
            styles.step,
            n < steps.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
          ]}>
          <View style={[styles.num, { backgroundColor: t.fill }]}>
            <Text variant="caption" style={{ fontFamily: fonts.monoMedium }}>
              {n + 1}
            </Text>
          </View>
          <Text style={{ flex: 1, lineHeight: 21 }}>{s}</Text>
        </View>
      ))}
    </Group>
  );
}

// ---- Previews (sample data)

function Bars({ height }: { height: number }) {
  const { t } = useTheme();
  const max = Math.max(...SAMPLE_BARS);
  return (
    <View style={[styles.bars, { height }]}>
      {SAMPLE_BARS.map((v, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: `${(v / max) * 100}%`,
            borderRadius: 2,
            backgroundColor: i === SAMPLE_BARS.length - 1 ? t.hi : t.fill,
          }}
        />
      ))}
    </View>
  );
}

function Tile({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  const { t } = useTheme();
  return (
    <View style={[styles.tile, wide && styles.tileWide, { backgroundColor: t.surface, borderColor: t.border }]}>
      {children}
    </View>
  );
}

function SmallPreview({ attention }: { attention?: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  if (attention) {
    return (
      <Tile>
        <Text variant="caption" muted style={styles.mono}>
          {tr('widgets.preview.bounce')}
        </Text>
        <Text style={styles.big} color={t.warn}>
          {formatPercent(0.018)}
        </Text>
        <View style={{ flex: 1 }} />
        <Text variant="caption" muted numberOfLines={1}>
          {tr('widgets.preview.pending')}
        </Text>
      </Tile>
    );
  }
  return (
    <Tile>
      <Text variant="caption" muted style={styles.mono}>
        {tr('widgets.preview.sent')}
      </Text>
      <Text style={styles.big}>{formatNumber(1284)}</Text>
      <View style={{ flex: 1 }} />
      <Bars height={36} />
    </Tile>
  );
}

function MediumPreview() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  return (
    <Tile wide>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View>
          <Text variant="caption" muted style={styles.mono}>
            {tr('widgets.preview.sent')}
          </Text>
          <Text style={styles.big}>{formatNumber(1284)}</Text>
        </View>
        <Text variant="caption" style={styles.mono} color={t.ok}>
          {formatPercent(0.12, { signed: true })}
        </Text>
      </View>
      <View style={{ flex: 1 }} />
      <Bars height={40} />
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Text variant="caption" muted style={styles.mono}>
          {tr('widgets.preview.delivered')} {formatPercent(0.991)}
        </Text>
        <Text variant="caption" muted style={styles.mono}>
          Bounce {formatPercent(0.004)}
        </Text>
      </View>
    </Tile>
  );
}

function InboxPreview() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const rows = [
    { from: 'Ana Souza', subject: tr('widgets.preview.subject1'), unread: true },
    { from: 'GitHub', subject: tr('widgets.preview.subject2'), unread: true },
    { from: 'Pedro', subject: tr('widgets.preview.subject3'), unread: false },
  ];
  return (
    <Tile wide>
      <Text variant="caption" muted style={styles.mono}>
        {tr('widgets.preview.unread', { count: 2 })}
      </Text>
      <View style={{ gap: 8, marginTop: 4 }}>
        {rows.map((r) => (
          <View key={r.from} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={[styles.unread, { backgroundColor: r.unread ? t.hi : 'transparent' }]} />
            <Text variant="secondary" style={{ fontFamily: fonts.semibold, width: 72 }} numberOfLines={1}>
              {r.from}
            </Text>
            <Text variant="secondary" muted style={{ flex: 1 }} numberOfLines={1}>
              {r.subject}
            </Text>
          </View>
        ))}
      </View>
    </Tile>
  );
}

// The lock screen draws widgets in one tint over the wallpaper.
function LockPreview() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  return (
    <View style={[styles.tile, styles.lockFrame, { backgroundColor: t.fill, borderColor: t.border }]}>
      <Text style={[styles.lockClock, { color: t.text }]}>9:41</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={[styles.lockCircle, { borderColor: t.text }]}>
          <Text style={[styles.mono, { fontSize: 15 }]}>3</Text>
        </View>
        <View style={[styles.lockRect, { backgroundColor: t.surface }]}>
          <Text variant="caption" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
            re:
          </Text>
          <Text variant="caption" muted style={styles.mono} numberOfLines={1}>
            {tr('widgets.preview.lockLine')}
          </Text>
        </View>
      </View>
    </View>
  );
}

const TILE = 152;

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  gallery: { marginHorizontal: -20 },
  galleryRow: { paddingHorizontal: 20, gap: 12 },
  tile: { width: TILE, height: TILE, borderRadius: 22, borderWidth: 1, padding: 14, gap: 2 },
  tileWide: { width: TILE * 2 + 12 },
  mono: { fontFamily: fonts.mono },
  big: { fontFamily: fonts.monoMedium, fontSize: 28, lineHeight: 34 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  unread: { width: 6, height: 6, borderRadius: 3 },
  lockFrame: { width: TILE * 1.4, alignItems: 'center', justifyContent: 'center', gap: 10 },
  lockClock: { fontFamily: fonts.semibold, fontSize: 40, lineHeight: 46, letterSpacing: -1 },
  lockCircle: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  lockRect: { width: 120, height: 44, borderRadius: 12, paddingHorizontal: 10, justifyContent: 'center' },
  kind: { paddingVertical: 12, gap: 2 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  num: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 0 },
  note: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: radius.card, padding: 14 },
  locked: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 6 },
});
