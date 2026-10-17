import { router } from 'expo-router';
import { Inbox as InboxIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Inbox } from '@/api/inboxes';
import { divider } from '@/components/controls';
import { AddButton, TopBar } from '@/components/list';
import { SkeletonList } from '@/components/skeleton';
import { Text } from '@/components/text';
import { useInboxes } from '@/features/inbox';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// "Gerenciar inboxes", from the inbox switcher: create, rename and delete inboxes (Inboxes API, private beta).
export default function Inboxes() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const inboxes = useInboxes();
  const list = inboxes.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('inboxes.new')} onPress={() => router.push('/new/inbox')} />
      </TopBar>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <RefreshControl
            tintColor={t.muted}
            refreshing={inboxes.isRefetching}
            onRefresh={() => void inboxes.refetch()}
          />
        }>
        <View style={{ gap: 6 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('inboxes.title')}
          </Text>
          <Text variant="secondary" muted style={{ lineHeight: 18 }}>
            {tr('inboxes.intro')}
          </Text>
        </View>

        {inboxes.isPending ? (
          <SkeletonList rows={3} flush />
        ) : inboxes.isError ? (
          <View style={{ gap: 12, alignItems: 'flex-start' }}>
            <Text muted>{tr('inbox.loadError')}</Text>
            <Pressable accessibilityRole="button" onPress={() => inboxes.refetch()} hitSlop={8}>
              <Text variant="bodyMedium">{tr('inbox.retry')}</Text>
            </Pressable>
          </View>
        ) : list.length === 0 ? (
          <Text muted>{tr('inboxes.empty')}</Text>
        ) : (
          <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            {list.map((i, n) => (
              <InboxRow key={i.id} item={i} last={n === list.length - 1} />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function InboxRow({ item, last }: { item: Inbox; last: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  // The dashboard fills the name with the address by default, which would print it twice.
  const named = !!item.name && item.name !== item.email_address;
  const sub = [named ? item.name : null, item.from_name ? tr('inboxes.as', { name: item.from_name }) : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.email_address, sub].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/new/inbox', params: { id: item.id } })}
      style={({ pressed }) => [styles.row, divider(t, last), pressed && { opacity: 0.6 }]}>
      <View style={[styles.icon, { backgroundColor: t.fill }]}>
        <InboxIcon size={18} color={t.text} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyMedium" numberOfLines={1}>
          {item.email_address}
        </Text>
        {!!sub && (
          <Text variant="secondary" muted numberOfLines={1}>
            {sub}
          </Text>
        )}
      </View>
      {item.unread > 0 && (
        <View style={[styles.count, { backgroundColor: t.priBg }]}>
          <Text variant="caption" color={t.priFg} style={{ fontFamily: fonts.monoMedium }}>
            {item.unread}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 16 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12 },
  icon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 24, borderRadius: radius.chip, paddingHorizontal: 8, paddingVertical: 3, alignItems: 'center' },
});
