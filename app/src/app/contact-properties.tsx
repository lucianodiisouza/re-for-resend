import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ContactProperty } from '@/api/resend';
import { ListState, Title } from '@/components/controls';
import { AddButton, Group, Row, TopBar } from '@/components/list';
import { PullRefresh } from '@/components/pull-refresh';
import { Text } from '@/components/text';
import { useContactProperties } from '@/features/audience';
import { confirmDeleteProperty, useDeleteContactProperty } from '@/features/contact-data';
import { useTheme } from '@/theme/theme';

// The team's custom contact properties: key, type and the fallback used when a contact has no value.
// Tap to change the fallback (the only thing the API lets change); touch and hold to delete.
export default function ContactProperties() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const list = useContactProperties();
  const del = useDeleteContactProperty();
  const items = list.data ?? [];

  const edit = (p: ContactProperty) => router.push({ pathname: '/new/contact-property', params: { id: p.id } });
  const remove = (p: ContactProperty) =>
    confirmDeleteProperty(tr, p.key, () =>
      del.mutate(p.id, { onError: (e) => Alert.alert(tr('contactData.deleteError'), e.message) }),
    );
  const manage = (p: ContactProperty) =>
    Alert.alert(p.key, undefined, [
      { text: tr('contactData.editFallback'), onPress: () => edit(p) },
      { text: tr('contactData.delete'), style: 'destructive', onPress: () => remove(p) },
      { text: tr('form.cancel'), style: 'cancel' },
    ]);

  const meta = (p: ContactProperty) =>
    [
      tr(`contactData.type.${p.type}`),
      p.fallback_value != null && p.fallback_value !== '' ? String(p.fallback_value) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar>
        <AddButton label={tr('contactData.newProperty')} onPress={() => router.push('/new/contact-property')} />
      </TopBar>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => list.refetch()} />}>
        <Title
          title={tr('contactData.propertiesTitle')}
          subtitle={list.data ? tr('contactData.propertyCount', { count: items.length }) : undefined}
        />
        {!list.data ? (
          <ListState
            pending={list.isPending}
            error={list.isError && tr('contactData.loadPropertiesError')}
            onRetry={() => list.refetch()}
            empty=""
          />
        ) : items.length === 0 ? (
          <Text muted>{tr('contactData.noProperties')}</Text>
        ) : (
          <Group>
            {items.map((p, n) => (
              <Row
                key={p.id}
                label={p.key}
                meta={meta(p)}
                mono
                sensitive="meta"
                last={n === items.length - 1}
                onPress={() => edit(p)}
                onLongPress={() => manage(p)}
              />
            ))}
          </Group>
        )}
        <Text variant="secondary" muted style={{ lineHeight: 19 }}>
          {tr('contactData.propertiesNote')}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
});
