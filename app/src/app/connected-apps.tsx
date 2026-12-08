import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { OAuthGrant } from '@/api/resend';
import { useAuth } from '@/auth/auth';
import { getAccessToken } from '@/auth/tokens';
import { Avatar } from '@/components/avatar';
import { Pill } from '@/components/controls';
import { TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { parseApiDate } from '@/features/emails';
import { clientHost, isReGrant, useGrants, useRevokeGrant } from '@/features/grants';
import { useTeam } from '@/features/team';
import { guard } from '@/lib/biometric';
import { formatDay } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const nameOf = (g: OAuthGrant, fallback: string) => g.client?.name?.trim() || clientHost(g) || fallback;

// "Apps conectados": every OAuth grant on the active team (what can act on it besides API keys), with
// revoke. re:'s own grant is marked; revoking the one of this device signs this team out here.
export default function ConnectedApps() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const team = useTeam();
  const { signOut } = useAuth();
  const q = useGrants();
  const revoke = useRevokeGrant();
  const data = q.data;

  const confirm = (g: OAuthGrant) => {
    const re = isReGrant(g, data?.reClient);
    const mine = g.id === data?.mine;
    const name = nameOf(g, tr('apps.unnamed'));
    Alert.alert(
      mine ? tr('apps.revokeMineTitle') : tr('apps.revokeTitle', { name }),
      mine ? tr('apps.revokeMineBody') : re ? tr('apps.revokeReBody') : tr('apps.revokeBody', { name }),
      [
        { text: tr('apps.cancel'), style: 'cancel' },
        {
          text: mine ? tr('apps.revokeMine') : tr('apps.revoke'),
          style: 'destructive',
          onPress: async () =>
            (await guard(tr('lock.confirm'))) &&
            revoke.mutate(
              { id: g.id, re, mine },
              {
                onSuccess: async () => {
                  // The grant behind this device's token is gone: leave the team the usual way.
                  if (mine) return signOut();
                  toast(tr('apps.revoked', { name }));
                  // Another re: grant could still be this device's (the token doesn't say which). A forced
                  // refresh tells: a dead grant takes the team off the device through the expired path.
                  if (re) await getAccessToken(true).catch(() => {});
                },
                onError: (e) => Alert.alert(tr('apps.revokeError'), e.message),
              },
            ),
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => q.refetch()} />}>
        <View style={{ gap: 4 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('apps.title')}
          </Text>
          <Text variant="secondary" muted sensitive>
            {data ? tr('apps.count', { count: data.active.length, team: team.name }) : tr('apps.subtitle')}
          </Text>
        </View>

        <Text variant="secondary" muted style={{ lineHeight: 19 }}>
          {tr('apps.intro')}
        </Text>

        {q.isPending ? (
          <SkeletonList rows={3} flush />
        ) : q.isError ? (
          <View style={{ gap: 12, alignItems: 'flex-start' }}>
            <Text muted>{tr('apps.loadError')}</Text>
            <Pressable accessibilityRole="button" onPress={() => q.refetch()} hitSlop={8} style={styles.retry}>
              <Text variant="bodyMedium">{tr('apps.retry')}</Text>
            </Pressable>
          </View>
        ) : data!.active.length === 0 ? (
          <Text muted>{tr('apps.empty')}</Text>
        ) : (
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            {data!.active.map((g, n) => (
              <GrantRow
                key={g.id}
                g={g}
                mine={g.id === data!.mine}
                reClient={data!.reClient}
                last={n === data!.active.length - 1}
                onRevoke={() => confirm(g)}
              />
            ))}
          </View>
        )}

        {!!data?.revoked.length && (
          <View style={{ gap: 8 }}>
            <Text variant="section">{tr('apps.revokedTitle')}</Text>
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              {data.revoked.slice(0, 20).map((g, n, all) => (
                <GrantRow key={g.id} g={g} reClient={data.reClient} last={n === all.length - 1} />
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function GrantRow({
  g,
  mine,
  reClient,
  last,
  onRevoke,
}: {
  g: OAuthGrant;
  mine?: boolean;
  reClient: string | null;
  last: boolean;
  onRevoke?: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const re = isReGrant(g, reClient);
  const name = nameOf(g, tr('apps.unnamed'));
  const host = clientHost(g);
  const when = g.revoked_at
    ? tr('apps.revokedOn', { date: formatDay(parseApiDate(g.revoked_at)) })
    : tr('apps.since', { date: formatDay(parseApiDate(g.created_at)) });

  return (
    <View
      style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider }]}
      accessible={!onRevoke}
      accessibilityLabel={`${name}, ${g.scopes.join(', ')}, ${when}`}>
      <Avatar name={name} seed={g.client_id} size={36} />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={styles.line}>
          <Text
            variant="bodyMedium"
            numberOfLines={1}
            style={{ flexShrink: 1 }}
            color={g.revoked_at ? t.muted : t.text}>
            {name}
          </Text>
          {re && <Pill label={mine ? tr('apps.thisDevice') : 're:'} fg={t.selFg} bg={t.selBg} />}
        </View>
        {!!host && host !== name && (
          <Text variant="caption" muted numberOfLines={1} style={{ fontFamily: fonts.mono }}>
            {host}
          </Text>
        )}
        <Text variant="caption" muted numberOfLines={2} style={{ fontFamily: fonts.mono }}>
          {g.scopes.join(' · ') || '—'}
        </Text>
        <Text variant="caption" muted>
          {when}
        </Text>
      </View>
      {onRevoke && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('apps.revokeNamed', { name })}
          onPress={onRevoke}
          hitSlop={4}
          style={({ pressed }) => [styles.revoke, { borderColor: t.border }, pressed && { opacity: 0.6 }]}>
          <Text variant="secondary" color={t.warn} style={{ fontFamily: fonts.medium }}>
            {tr('apps.revoke')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  revoke: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderRadius: radius.chip, justifyContent: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
});
