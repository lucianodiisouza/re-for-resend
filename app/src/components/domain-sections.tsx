import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Switch, View } from 'react-native';

import type { DomainClaim, DomainDetail, DomainTls } from '@/api/resend';
import { Pill } from '@/components/controls';
import { RecordCard } from '@/components/dns';
import { Group, Row } from '@/components/list';
import { Prompt } from '@/components/prompt';
import { Text } from '@/components/text';
import { Button, Card, Segmented } from '@/components/ui';
import {
  claimOpen,
  claimRecord,
  domainColors,
  forgeRecord,
  knownTls,
  useClaimDomain,
  useDomainSettings,
  useEnableForge,
  useVerifyClaim,
  useVerifyForge,
} from '@/features/domains';
import { parseApiDate } from '@/features/emails';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { radius, type Palette } from '@/theme/tokens';

// A DNS label: letters, digits and hyphens, starting with a letter, ending with a letter or digit.
const LABEL = /^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/i;

// ---- Settings: tracking subdomain, TLS, sending/receiving (PATCH /domains/:id)

export function DomainSettings({ d }: { d: DomainDetail }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const set = useDomainSettings();
  const [editing, setEditing] = useState(false);
  const tls = knownTls(d);
  const sending = d.capabilities?.sending !== 'disabled';
  const receiving = d.capabilities?.receiving === 'enabled';

  const fail = (e: Error) => Alert.alert(tr('domainMore.error'), e.message);

  const setTls = (v: DomainTls) => {
    if (v === tls) return;
    const go = () => set.mutate({ id: d.id, tls: v }, { onError: fail });
    if (v === 'opportunistic') return go();
    Alert.alert(tr('domainMore.tlsEnforceTitle'), tr('domainMore.tlsEnforceBody'), [
      { text: tr('domainMore.cancel'), style: 'cancel' },
      { text: tr('domainMore.tlsEnforce'), style: 'destructive', onPress: go },
    ]);
  };

  // Turning one off stops mail at once, so it confirms; turning on just adds records to verify.
  const setCapability = (k: 'sending' | 'receiving', on: boolean) => {
    const go = () => set.mutate({ id: d.id, capabilities: { [k]: on ? 'enabled' : 'disabled' } }, { onError: fail });
    if (on) return go();
    Alert.alert(tr(`domainMore.${k}OffTitle`), tr(`domainMore.${k}OffBody`, { domain: d.name }), [
      { text: tr('domainMore.cancel'), style: 'cancel' },
      { text: tr('domainMore.turnOff'), style: 'destructive', onPress: go },
    ]);
  };

  const caps = [
    { k: 'sending' as const, on: sending },
    { k: 'receiving' as const, on: receiving },
  ];

  return (
    <>
      <View style={{ gap: 10 }}>
        <Group title={tr('domainMore.settings')}>
          <Row
            label={tr('domainMore.subdomain')}
            meta={d.tracking_subdomain ? `${d.tracking_subdomain}.${d.name}` : tr('domainMore.subdomainNone')}
            mono={!!d.tracking_subdomain}
            sensitive="meta"
            onPress={() => setEditing(true)}
            last
          />
        </Group>
      </View>

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('domainMore.tls')}</Text>
        <Segmented
          stretch
          value={(tls ?? '') as DomainTls}
          onChange={setTls}
          options={[
            { value: 'opportunistic', label: tr('domainMore.tlsOpportunistic') },
            { value: 'enforced', label: tr('domainMore.tlsEnforced') },
          ]}
        />
        <Text variant="caption" muted style={{ lineHeight: 17 }}>
          {tls === 'enforced'
            ? tr('domainMore.tlsEnforcedHint')
            : tls === 'opportunistic'
              ? tr('domainMore.tlsOpportunisticHint')
              : tr('domainMore.tlsUnknown')}
        </Text>
      </View>

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('domainMore.capabilities')}</Text>
        <Card style={{ paddingHorizontal: 14 }}>
          {caps.map(({ k, on }, i) => {
            // The API keeps at least one capability enabled.
            const lastOn = on && caps.filter((c) => c.on).length === 1;
            return (
              <View
                key={k}
                style={[
                  styles.toggle,
                  i === 0 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                ]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>{tr(`domainMore.${k}`)}</Text>
                  <Text variant="caption" muted>
                    {lastOn ? tr('domainMore.lastOne') : tr(`domainMore.${k}Hint`)}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel={tr(`domainMore.${k}`)}
                  value={on}
                  disabled={lastOn || set.isPending}
                  onValueChange={(v) => setCapability(k, v)}
                  trackColor={{ true: t.priBg, false: t.fill }}
                  thumbColor={on ? t.priFg : t.knobOff}
                  ios_backgroundColor={t.fill}
                />
              </View>
            );
          })}
        </Card>
      </View>

      <Prompt
        visible={editing}
        title={tr('domainMore.subdomainTitle')}
        message={tr('domainMore.subdomainBody', { domain: d.name })}
        initial={d.tracking_subdomain ?? ''}
        action={tr('domainMore.save')}
        busy={set.isPending}
        validate={(v) => LABEL.test(v)}
        input={{ autoCapitalize: 'none', autoCorrect: false, placeholder: 'links', maxLength: 63 }}
        onClose={() => setEditing(false)}
        onSubmit={(v) =>
          set.mutate(
            { id: d.id, tracking_subdomain: v.toLowerCase() },
            { onSuccess: () => setEditing(false), onError: fail },
          )
        }
      />
    </>
  );
}

// ---- Resend Forge (POST /domains/:id/forge, then verify with scope ['forge'])

export function ForgeSection({ d }: { d: DomainDetail }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const enable = useEnableForge();
  const verify = useVerifyForge();
  const [choosing, setChoosing] = useState(false);
  const rec = forgeRecord(d);
  const receiving = d.capabilities?.receiving === 'enabled';
  const mx = d.records.find((r) => r.record === 'Receiving');

  const activate = (returnPath?: string) =>
    enable.mutate(
      { id: d.id, returnPath },
      {
        onSuccess: () => setChoosing(false),
        onError: (e) => Alert.alert(tr('domainMore.forge.error'), e.message),
      },
    );

  const confirm = () =>
    Alert.alert(
      tr('domainMore.forge.activateTitle'),
      [tr('domainMore.forge.activateBody'), receiving && tr('domainMore.forge.activateReceiving')]
        .filter(Boolean)
        .join('\n\n'),
      [
        { text: tr('domainMore.cancel'), style: 'cancel' },
        ...(d.capabilities?.sending !== 'disabled'
          ? [{ text: tr('domainMore.forge.choose'), onPress: () => setChoosing(true) }]
          : []),
        { text: tr('domainMore.forge.auto'), onPress: () => activate() },
      ],
    );

  const c = rec ? domainColors(t, rec.status) : null;

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.headRow}>
        <Text variant="section">{tr('domainMore.forge.title')}</Text>
        {rec && c && (
          <Pill
            label={rec.status === 'verified' ? tr('domainMore.forge.on') : tr('domainMore.forge.pending')}
            fg={c.fg}
            bg={c.bg}
          />
        )}
      </View>
      {!rec ? (
        <>
          <Text variant="secondary" muted style={{ lineHeight: 19 }}>
            {tr('domainMore.forge.about')}
          </Text>
          <View style={{ flexDirection: 'row' }}>
            <Button
              kind="secondary"
              label={enable.isPending ? '…' : tr('domainMore.forge.activate')}
              onPress={enable.isPending ? undefined : confirm}
            />
          </View>
        </>
      ) : (
        <>
          <Card style={{ paddingHorizontal: 14 }}>
            <RecordCard r={rec} last />
          </Card>
          {receiving && mx && mx.status !== 'verified' && (
            <Text variant="caption" muted>
              {tr('domainMore.forge.mxNote')}
            </Text>
          )}
          {rec.status !== 'verified' && (
            <View style={{ flexDirection: 'row' }}>
              <Button
                kind="secondary"
                label={verify.isPending ? '…' : tr('domainMore.forge.verify')}
                onPress={() =>
                  !verify.isPending &&
                  verify.mutate(d.id, {
                    onError: (e) => Alert.alert(tr('domainMore.forge.verifyError'), e.message),
                  })
                }
              />
            </View>
          )}
          {verify.isSuccess && rec.status !== 'verified' && (
            <Text variant="caption" muted>
              {tr('domainMore.forge.verifying')}
            </Text>
          )}
        </>
      )}
      <Prompt
        visible={choosing}
        title={tr('domainMore.forge.chooseTitle')}
        message={tr('domainMore.forge.chooseBody')}
        action={tr('domainMore.forge.auto')}
        busy={enable.isPending}
        validate={(v) => LABEL.test(v)}
        input={{ autoCapitalize: 'none', autoCorrect: false, placeholder: 'forge', maxLength: 63 }}
        onClose={() => setChoosing(false)}
        onSubmit={(v) => activate(v.toLowerCase())}
      />
    </View>
  );
}

// ---- Claim (domain verified on another team): POST /domains/claim, /claim/verify, GET /claim

export function claimColors(t: Palette, s: DomainClaim['status']) {
  if (s === 'completed') return { fg: t.ok, bg: t.okBg };
  if (s === 'pending' || s === 'verified') return { fg: t.info, bg: t.infoBg };
  if (s === 'blocked' || s === 'failed' || s === 'expired') return { fg: t.warn, bg: t.warnBg };
  return { fg: t.neutral, bg: t.fill };
}

export function ClaimSection({ c, domain }: { c: DomainClaim; domain: DomainDetail }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const verify = useVerifyClaim();
  const restart = useClaimDomain();
  const col = claimColors(t, c.status);
  const open = claimOpen(c.status);

  const doVerify = () =>
    !verify.isPending &&
    verify.mutate(c.domain_id, { onError: (e) => Alert.alert(tr('domainMore.claim.verifyError'), e.message) });

  // An expired or failed claim starts over with the same name; Resend may hand back a new placeholder.
  const doRestart = () =>
    !restart.isPending &&
    restart.mutate(
      { name: c.name, region: c.region },
      {
        onSuccess: (n) =>
          n.domain_id !== domain.id && router.replace({ pathname: '/domain/[id]', params: { id: n.domain_id } }),
        onError: (e) => Alert.alert(tr('domainMore.claim.error'), e.message),
      },
    );

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.headRow}>
        <Text variant="section">{tr('domainMore.claim.title')}</Text>
        <Pill label={tr(`domainMore.claim.status.${c.status}`, { defaultValue: c.status })} fg={col.fg} bg={col.bg} />
      </View>
      <View style={[styles.banner, { backgroundColor: c.status === 'blocked' ? t.warnBg : t.infoBg }]}>
        <Text variant="secondary" sensitive style={{ lineHeight: 19 }}>
          {tr(`domainMore.claim.body.${c.status}`, { domain: c.name, defaultValue: '' })}
          {c.status === 'blocked' && c.blocked_reason
            ? `\n${tr(`domainMore.claim.blocked.${c.blocked_reason}`, { defaultValue: c.blocked_reason })}`
            : ''}
          {c.status === 'failed' && c.failure_reason ? `\n${c.failure_reason}` : ''}
        </Text>
      </View>
      {(c.status === 'pending' || c.status === 'blocked') && (
        <Card style={{ paddingHorizontal: 14 }}>
          <RecordCard r={claimRecord(c)} last />
        </Card>
      )}
      {open && (
        <Text variant="caption" muted>
          {tr('domainMore.claim.expires', { date: formatDateTime(parseApiDate(c.expires_at)) })}
        </Text>
      )}
      {(c.status === 'pending' || c.status === 'blocked') && (
        <View style={{ flexDirection: 'row' }}>
          <Button
            label={
              verify.isPending
                ? '…'
                : c.status === 'pending'
                  ? tr('domainMore.claim.verify')
                  : tr('domainMore.claim.verifyAgain')
            }
            onPress={doVerify}
          />
        </View>
      )}
      {(c.status === 'expired' || c.status === 'failed' || c.status === 'canceled' || c.status === 'superseded') && (
        <View style={{ flexDirection: 'row' }}>
          <Button
            kind="secondary"
            label={restart.isPending ? '…' : tr('domainMore.claim.restart')}
            onPress={doRestart}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  banner: { borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 12 },
});
