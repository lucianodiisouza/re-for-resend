import { router, useLocalSearchParams } from 'expo-router';
import { Ban, Check, ChevronRight, Lightbulb } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListState } from '@/components/controls';
import { TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { SkeletonRows } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { Card } from '@/components/ui';
import { useDomainMute } from '@/features/alerts';
import { reasonOf, type BounceReason } from '@/features/bounce-reasons';
import { useBounceGroup, useSuppressMany, type BounceRow } from '@/features/bounces';
import i18n from '@/i18n';
import { guard } from '@/lib/biometric';
import { daysAgo, formatDateTime, formatDay, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Bounces agrupados (lt-PushLanding / dk-PushLanding): where a push or an Atividade item about several
// bounces (or spam complaints) lands. `ids` is a comma-separated list of email ids.
//
// "Motivo" shows Resend's bounce class (Permanent/General...), which no API returns: it comes from the
// pushes (features/bounce-reasons.ts), so emails seen only in the list have none and the card hides.
// There is no SMTP code: the relay never keeps the diagnostic, which can quote the address.
// "Silenciar esse domínio por 24 h" asks the relay to skip bounce/complaint pushes for that domain.

const MARK = '\u0000';

// "Última hora · 22:18–22:31" while the newest is under an hour old, "Hoje · 09:02–09:40" within a
// day, and both dates when the span crosses days.
function span(first: number, last: number): [string, string] {
  const times = first === last ? formatTime(first) : `${formatTime(first)}–${formatTime(last)}`;
  if (Date.now() - last < 3_600_000) return [i18n.t('bounces.lastHour'), times];
  if (daysAgo(first) !== daysAgo(last)) return ['', `${formatDateTime(first)} – ${formatDateTime(last)}`];
  const n = daysAgo(last);
  return [n === 0 ? i18n.t('activity.today') : n === 1 ? i18n.t('activity.yesterday') : formatDay(last), times];
}

export default function Bounces() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const { ids: raw } = useLocalSearchParams<{ ids?: string }>();
  const ids = [...new Set((raw ?? '').split(',').filter(Boolean))];
  const g = useBounceGroup(ids);
  const suppress = useSuppressMany();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);

  const count = g.rows.length || ids.length;
  const first = g.rows[0]?.ms;
  const last = g.rows.at(-1)?.ms;
  const [day, range] = first == null || last == null ? ['', ''] : span(first, last);
  const [pre, post = ''] = tr(`bounces.${g.kind}${g.domain ? 'In' : ''}`, {
    count,
    domain: MARK,
  }).split(MARK);
  const n = g.addresses.length;
  const mute = useDomainMute(g.domain);

  // Reasons the pushes brought, grouped by class: "Permanent · General" × 3.
  const known = g.rows.map((e) => reasonOf(e.id)).filter((r): r is BounceReason => !!r);
  const groups = [...new Map(known.map((r) => [`${r.type}/${r.subType ?? ''}`, r])).entries()].map(([k, r]) => ({
    r,
    count: known.filter((x) => `${x.type}/${x.subType ?? ''}` === k).length,
  }));
  const types = new Set(known.map((r) => r.type));
  const whole = g.kind === 'bounced' && known.length === g.rows.length && types.size === 1;
  const pill = whole && types.has('Permanent') ? 'hard' : whole && types.has('Transient') ? 'soft' : g.kind;

  async function toggleMute() {
    try {
      if (mute.until) {
        await mute.unmute();
        toast(tr('bounces.unmuted', { domain: g.domain }));
      } else {
        await mute.mute();
        toast(tr('bounces.muted', { domain: g.domain }));
      }
    } catch {
      toast(tr('bounces.muteFailed'), { kind: 'warn' });
    }
  }

  async function run() {
    if (!n || suppress.isPending || !(await guard(tr('bounces.guard', { count: n })))) return;
    setStep(0);
    suppress.mutate(
      { addresses: g.addresses, onStep: setStep },
      {
        onSuccess: (r) => {
          if (!r.failed.length) {
            setDone(true);
            toast(tr('push.suppressed', { count: r.ok }));
          } else
            toast(tr('bounces.partial', { ok: r.ok, count: n }), {
              kind: 'warn',
              action: { label: tr('bounces.retry'), onPress: () => void run() },
            });
        },
        onError: () =>
          toast(tr('push.suppressFailed'), {
            kind: 'warn',
            action: { label: tr('bounces.retry'), onPress: () => void run() },
          }),
      },
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 16 }]}
        refreshControl={<PullRefresh onRefresh={g.refetch} />}>
        <View style={styles.head}>
          <View style={[styles.pill, { backgroundColor: t.warnBg }]}>
            <View style={[styles.pillDot, { backgroundColor: t.warn }]} />
            <Text variant="caption" color={t.warn} style={{ fontFamily: fonts.medium }}>
              {tr(`bounces.pill.${pill}`)}
            </Text>
          </View>
          <Text variant="detailTitle" style={styles.title} accessibilityRole="header">
            {pre}
            {!!g.domain && (
              <Text variant="detailTitle" style={styles.title} sensitive>
                {g.domain}
              </Text>
            )}
            {post}
          </Text>
          {!!range && (
            <Text variant="secondary" muted>
              {!!day && `${day} · `}
              <Text variant="secondary" muted style={{ fontFamily: fonts.mono }}>
                {range}
              </Text>
            </Text>
          )}
        </View>

        {g.kind === 'bounced' && groups.length > 0 && (
          <View style={styles.section}>
            <Text variant="section">{tr('bounces.reason')}</Text>
            <Card style={{ ...styles.card, ...styles.reason }}>
              {groups.map(({ r, count }) => (
                <View key={`${r.type}/${r.subType}`} style={{ gap: 4 }}>
                  <Text style={{ fontFamily: fonts.mono }}>
                    {[r.type, r.subType].filter(Boolean).join(' · ')}
                    {groups.length > 1 ? ` × ${count}` : ''}
                  </Text>
                  <Text variant="secondary" muted style={{ lineHeight: 18 }}>
                    {tr(`bounces.why.${['Permanent', 'Transient'].includes(r.type) ? r.type : 'other'}`, { count })}
                  </Text>
                </View>
              ))}
            </Card>
          </View>
        )}

        <View style={styles.section}>
          <Text variant="section">{tr('bounces.affected')}</Text>
          {g.pending && !g.rows.length ? (
            <Card style={styles.card}>
              <SkeletonRows rows={Math.min(Math.max(ids.length, 1), 3)} h={56} />
            </Card>
          ) : !g.rows.length ? (
            <ListState
              error={g.failed && tr('bounces.failed')}
              onRetry={() => void g.refetch()}
              empty={tr('bounces.empty')}
            />
          ) : (
            <Card style={styles.card}>
              {g.rows.map((e, i) => (
                <EmailRow key={e.id} e={e} last={i === g.rows.length - 1} />
              ))}
            </Card>
          )}
          {g.unseen > 0 && !g.pending && (
            <Text variant="secondary" muted style={styles.unseen}>
              {tr('bounces.unseen', { count: g.unseen })}
            </Text>
          )}
        </View>

        {!!g.domain && g.addresses.length > 1 && (
          <View style={[styles.hint, { borderColor: t.border }]}>
            <Lightbulb size={18} color={t.muted} strokeWidth={2} style={{ marginTop: 1 }} />
            <Text variant="secondary" muted style={{ flex: 1, lineHeight: 18 }}>
              {tr(`bounces.hint.${g.kind}`)}
            </Text>
          </View>
        )}

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              disabled: !n || done,
              busy: suppress.isPending,
            }}
            disabled={!n || done || suppress.isPending}
            onPress={() => void run()}
            style={({ pressed }) => [
              styles.primary,
              { backgroundColor: done ? t.okBg : t.priBg },
              !n && { opacity: 0.5 },
              pressed && { opacity: 0.8 },
            ]}>
            <View style={styles.primaryLabel}>
              {suppress.isPending ? (
                <ActivityIndicator size="small" color={t.priFg} />
              ) : done ? (
                <Check size={18} color={t.ok} strokeWidth={2} />
              ) : (
                <Ban size={18} color={t.priFg} strokeWidth={2} />
              )}
              <Text color={done ? t.ok : t.priFg} style={styles.primaryText} numberOfLines={1}>
                {suppress.isPending
                  ? tr('bounces.suppressing', { done: step, count: n })
                  : done
                    ? tr('bounces.suppressedAll', { count: n })
                    : tr('bounces.suppress', { count: n })}
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate('/emails?filter=problems')}
            style={({ pressed }) => [
              styles.secondary,
              { backgroundColor: t.surface, borderColor: t.border },
              pressed && { opacity: 0.6 },
            ]}>
            <Text variant="bodyMedium">{tr('bounces.viewInEmails')}</Text>
          </Pressable>
          {mute.available && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: mute.pending }}
              disabled={mute.pending}
              onPress={() => void toggleMute()}
              style={({ pressed }) => [styles.mute, pressed && { opacity: 0.6 }]}>
              <Text variant="secondary" muted style={{ textAlign: 'center' }}>
                {mute.until ? tr('bounces.mutedUntil', { time: formatTime(mute.until) }) : tr('bounces.mute')}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function EmailRow({ e, last }: { e: BounceRow; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const time = formatTime(e.ms);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${e.to.join(', ')}, ${e.subject || tr('mail.noSubject')}, ${time}`}
      onPress={() => router.push({ pathname: '/email/[id]', params: { id: e.id } })}
      style={({ pressed }) => [
        styles.row,
        !last && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: t.divider,
        },
        pressed && { opacity: 0.6 },
      ]}>
      <View style={styles.rowText}>
        <Text numberOfLines={1} sensitive>
          {e.to.join(', ')}
        </Text>
        <Text variant="secondary" muted numberOfLines={1} sensitive={!!e.subject}>
          {e.subject || tr('mail.noSubject')}
        </Text>
      </View>
      <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
        {time}
      </Text>
      <ChevronRight size={16} color={t.muted} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 4, gap: 14 },
  head: { gap: 8 },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.chip,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  title: { lineHeight: 29 },
  section: { gap: 8 },
  card: { paddingHorizontal: 14, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  unseen: { paddingHorizontal: 4 },
  reason: { paddingVertical: 14, gap: 12 },
  mute: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  hint: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.input,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  actions: { marginTop: 'auto', paddingTop: 10, gap: 8 },
  primary: {
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: radius.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  primaryLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  primaryText: { fontFamily: fonts.semibold, fontSize: 16, flexShrink: 1 },
  secondary: {
    minHeight: 48,
    borderRadius: radius.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
});
