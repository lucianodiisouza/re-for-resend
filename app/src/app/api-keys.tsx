import { router } from 'expo-router';
import { Clock, ShieldAlert, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ApiKey } from '@/api/resend';
import { AddButton, TopBar } from '@/components/list';
import { Prompt } from '@/components/prompt';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { PullRefresh } from '@/components/pull-refresh';
import { useRenameApiKey } from '@/features/actions';
import { parseApiDate } from '@/features/emails';
import { idleDays, useApiKeys, useRevokeApiKey } from '@/features/ops';
import { useTeam } from '@/features/team';
import { formatAgo, formatDay } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { guard } from '@/lib/biometric';

// "usada há 3 h" within a day, then "usada em 13 de out.".
function usedLabel(tr: (k: string, o?: Record<string, unknown>) => string, k: ApiKey) {
  if (!k.last_used_at) return tr('keys.neverUsed');
  const ms = parseApiDate(k.last_used_at);
  return Date.now() - ms < 86_400_000
    ? tr('keys.usedAgo', { when: formatAgo(ms) })
    : tr('keys.usedOn', { when: formatDay(ms) });
}

export default function ApiKeys() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const team = useTeam();
  const keys = useApiKeys();
  const revoke = useRevokeApiKey();
  const rename = useRenameApiKey();
  const [editing, setEditing] = useState<ApiKey>();

  const confirm = (k: ApiKey) => {
    const used = usedLabel(tr, k);
    Alert.alert(tr('keys.revokeTitle', { name: k.name }), tr('keys.revokeBody', { used }), [
      { text: tr('keys.cancel'), style: 'cancel' },
      {
        text: tr('keys.revoke'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) &&
          revoke.mutate(k.id, {
            onSuccess: () => toast(tr('toast.keyRevoked'), { mono: '401.', ms: 4000 }),
            onError: () => Alert.alert(tr('keys.revokeError')),
          }),
      },
    ]);
  };

  const list = keys.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('newKey.title')} onPress={() => router.push('/new/api-key')} />
      </TopBar>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => keys.refetch()} />}>
        <View style={{ gap: 4 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('keys.title')}
          </Text>
          {keys.data && (
            <Text variant="secondary" sensitive muted>
              {tr('keys.count', { count: list.length, team: team.name })}
            </Text>
          )}
        </View>

        <View style={[styles.hint, { borderColor: t.border }]}>
          <ShieldAlert size={16} color={t.muted} strokeWidth={2} />
          <Text variant="secondary" muted style={{ flex: 1 }}>
            {tr('keys.hint')}
          </Text>
        </View>

        {keys.isPending ? (
          <SkeletonList rows={5} flush />
        ) : keys.isError ? (
          <View style={{ gap: 12, alignItems: 'flex-start' }}>
            <Text muted>{tr('keys.loadError')}</Text>
            <Pressable accessibilityRole="button" onPress={() => keys.refetch()} hitSlop={12}>
              <Text variant="bodyMedium">{tr('keys.retry')}</Text>
            </Pressable>
          </View>
        ) : list.length === 0 ? (
          <Text muted>{tr('keys.empty')}</Text>
        ) : (
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            {list.map((k, n) => (
              <KeyRow
                key={k.id}
                item={k}
                last={n === list.length - 1}
                onRevoke={() => confirm(k)}
                onRename={() => setEditing(k)}
              />
            ))}
          </View>
        )}

        <Text variant="secondary" muted style={{ lineHeight: 19 }}>
          {tr('keys.footnote')}
        </Text>
      </ScrollView>
      <Prompt
        visible={!!editing}
        title={tr('keys.rename')}
        initial={editing?.name}
        action={tr('keys.save')}
        busy={rename.isPending}
        input={{ autoCapitalize: 'none', autoCorrect: false, maxLength: 50 }}
        onClose={() => setEditing(undefined)}
        onSubmit={(name) =>
          editing &&
          rename.mutate(
            { id: editing.id, name },
            { onSuccess: () => setEditing(undefined), onError: (e) => Alert.alert(tr('keys.renameError'), e.message) },
          )
        }
      />
    </View>
  );
}

function KeyRow({
  item,
  last,
  onRevoke,
  onRename,
}: {
  item: ApiKey;
  last: boolean;
  onRevoke: () => void;
  onRename: () => void;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const idle = idleDays(item);
  const used = usedLabel(tr, item);
  const status =
    idle == null ? used : item.last_used_at ? tr('keys.idle', { count: idle }) : tr('keys.idleNever', { count: idle });

  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={40}
      overshootRight={false}
      renderRightActions={() => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('keys.revokeNamed', { name: item.name })}
          onPress={onRevoke}
          style={[styles.action, { backgroundColor: t.warn }]}>
          <Trash2 size={18} color={t.surface} strokeWidth={2} />
          <Text variant="secondary" color={t.surface} style={{ fontFamily: fonts.semibold }}>
            {tr('keys.revoke')}
          </Text>
        </Pressable>
      )}>
      <Pressable
        onPress={onRename}
        accessibilityRole="button"
        accessibilityHint={tr('keys.renameHint')}
        accessibilityLabel={`${item.name}, ${status}`}
        accessibilityActions={[{ name: 'revoke', label: tr('keys.revoke') }]}
        onAccessibilityAction={onRevoke}
        style={[
          styles.row,
          { backgroundColor: t.surface },
          !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
        ]}>
        <View style={styles.line}>
          <Text variant="bodyMedium" sensitive numberOfLines={1} style={{ flex: 1 }}>
            {item.name}
          </Text>
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {formatDay(parseApiDate(item.created_at))}
          </Text>
        </View>
        {idle == null ? (
          <Text variant="caption" muted>
            {used}
          </Text>
        ) : (
          <View style={styles.idle}>
            <Clock size={13} color={t.warn} strokeWidth={2} />
            <Text variant="caption" color={t.warn} style={{ fontFamily: fonts.medium }}>
              {status}
            </Text>
          </View>
        )}
      </Pressable>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  row: { paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  idle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  action: { minWidth: 112, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', gap: 6 },
});
