import { router } from 'expo-router';
import { Check, Pencil, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth';
import { Prompt } from '@/components/prompt';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { setAlias, useTeamNames } from '@/features/team';
import { track } from '@/lib/analytics';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Team switcher (reference: lt-TeamSwitcher). Each team is its own OAuth grant on this device; names
// are local aliases. Any number of teams, all free.
export default function Teams() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const { teams, team: active, switchTeam, signIn } = useAuth();
  const name = useTeamNames();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // The OAuth return can rebuild the stack under this screen, and a send-only team swaps the whole stack
  // for the limited screen: then there is nothing to go back to, and the stack's guards already moved on.
  const close = () => router.canGoBack() && router.back();

  const pick = async (id: string) => {
    if (id === active) return close();
    await switchTeam(id);
    close();
    toast(tr('teams.switched', { name: name(id) }));
  };

  const add = async () => {
    setAdding(true);
    const err = await signIn();
    setAdding(false);
    if (err === 'cancelled') return;
    if (err) return Alert.alert(tr(`login.error.${err}`));
    close();
    // Resend's consent screen picks the team; choosing one already saved just renews its grant.
    toast(tr('teams.added'));
  };

  return (
    <ScrollView
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
      <Text variant="detailTitle" accessibilityRole="header">
        {tr('teams.title')}
      </Text>
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        {teams.map((id, n) => {
          const on = id === active;
          const label = name(id);
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => pick(id)}
              style={({ pressed }) => [
                styles.row,
                n < teams.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                pressed && { opacity: 0.6 },
              ]}>
              <View style={[styles.avatar, { backgroundColor: on ? t.priBg : t.fill }]}>
                <Text sensitive style={{ fontFamily: fonts.bold }} color={on ? t.priFg : t.text}>
                  {label.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text sensitive numberOfLines={1}>{label}</Text>
                <Text variant="caption" sensitive muted numberOfLines={1} style={{ fontFamily: fonts.mono }}>
                  {id}
                </Text>
              </View>
              {on && <Check size={18} color={t.text} strokeWidth={2} />}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('teams.rename', { name: label })}
                hitSlop={8}
                onPress={() => setRenaming(id)}
                style={styles.icon}>
                <Pencil size={16} color={t.muted} strokeWidth={2} />
              </Pressable>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => !adding && add()}
        style={({ pressed }) => [styles.add, { borderColor: t.border }, pressed && { opacity: 0.6 }]}>
        <Plus size={18} color={t.text} strokeWidth={2} />
        <Text style={{ fontFamily: fonts.medium }}>{adding ? '…' : tr('teams.add')}</Text>
      </Pressable>

      <Text variant="caption" muted style={{ lineHeight: 18 }}>
        {tr('teams.note')}{' '}
        <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
          10 req/s
        </Text>
        .
      </Text>

      <Prompt
        visible={renaming != null}
        title={tr('teams.renameTitle')}
        message={tr('teams.renameBody')}
        initial={renaming ? name(renaming) : ''}
        action={tr('automations.save')}
        onClose={() => setRenaming(null)}
        onSubmit={(v) => {
          if (renaming) {
            setAlias(renaming, v);
            track('team_renamed');
          }
          setRenaming(null);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 24, gap: 18 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
  avatar: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.card,
    paddingHorizontal: 16,
    minHeight: 52,
  },
});
