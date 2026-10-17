import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListState, Pill, Title } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { Segmented } from '@/components/ui';
import { useSegmentCounts, useSegments, useTopics } from '@/features/audience';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

type Tab = 'segments' | 'topics';

export default function Segments() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('segments');
  const segments = useSegments();
  const counts = useSegmentCounts();
  const topics = useTopics();

  const refresh = () => {
    segments.refetch();
    counts.refetch();
    topics.refetch();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <RefreshControl
            tintColor={t.muted}
            refreshing={segments.isRefetching || topics.isRefetching}
            onRefresh={refresh}
          />
        }>
        <Title title={tr('segments.title')} />
        <Segmented<Tab>
          stretch
          value={tab}
          onChange={setTab}
          options={[
            { value: 'segments', label: tr('segments.tabSegments') },
            { value: 'topics', label: tr('segments.tabTopics') },
          ]}
        />

        {tab === 'segments' ? (
          !segments.data ? (
            <ListState
              pending={segments.isPending}
              error={segments.isError && tr('segments.loadError')}
              onRetry={refresh}
              empty=""
            />
          ) : segments.data.length === 0 ? (
            <Text muted>{tr('segments.noSegments')}</Text>
          ) : (
            <Group title={tr('segments.segmentCount', { count: segments.data.length })}>
              {segments.data.map((s, n) => {
                const c = counts.data?.by[s.id];
                return (
                  <Row
                    key={s.id}
                    label={s.name}
                    meta={c != null ? tr('segments.contacts', { count: c, n: formatNumber(c) }) : undefined}
                    mono
                    last={n === segments.data!.length - 1}
                    onPress={() => router.push({ pathname: '/contacts', params: { segment: s.id } })}
                  />
                );
              })}
            </Group>
          )
        ) : !topics.data ? (
          <ListState
            pending={topics.isPending}
            error={topics.isError && tr('segments.loadError')}
            onRetry={refresh}
            empty=""
          />
        ) : topics.data.length === 0 ? (
          <Text muted>{tr('segments.noTopics')}</Text>
        ) : (
          <View style={{ gap: 12 }}>
            <Text variant="section">{tr('segments.topicCount', { count: topics.data.length })}</Text>
            <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              {topics.data.map((p, n) => (
                <View
                  key={p.id}
                  style={[
                    styles.topic,
                    n < topics.data!.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderColor: t.divider,
                    },
                  ]}>
                  <View style={styles.line}>
                    <Text variant="bodyMedium" numberOfLines={1} style={{ flex: 1 }}>
                      {p.name}
                    </Text>
                    <Pill
                      label={p.default_subscription === 'opt_in' ? tr('segments.optIn') : tr('segments.optOut')}
                      fg={p.default_subscription === 'opt_in' ? t.ok : t.neutral}
                      bg={p.default_subscription === 'opt_in' ? t.okBg : t.fill}
                    />
                  </View>
                  {!!p.description && (
                    <Text variant="secondary" muted>
                      {p.description}
                    </Text>
                  )}
                  {p.visibility === 'private' && (
                    <Text variant="caption" muted>
                      {tr('segments.private')}
                    </Text>
                  )}
                </View>
              ))}
            </View>
            <Text variant="secondary" muted style={{ lineHeight: 19 }}>
              {tr('segments.topicsNote')}
            </Text>
          </View>
        )}
        {counts.isFetching && tab === 'segments' && !counts.data && <ActivityIndicator color={t.muted} />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  topic: { paddingVertical: 12, gap: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
