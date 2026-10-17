import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { Button, Segmented } from '@/components/ui';
import { editedLabel, useTemplate } from '@/features/audience';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

type Tab = 'variables' | 'html';

export default function TemplateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useTemplate(id);
  const [tab, setTab] = useState<Tab>('variables');
  const x = q.data;

  if (!x) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        <View style={styles.center}>
          {q.isError ? <Text muted>{tr('templates.loadError')}</Text> : <ActivityIndicator color={t.muted} />}
        </View>
      </View>
    );
  }

  const published = x.status === 'published';
  const vars = x.variables ?? [];
  const info = [
    { label: tr('templates.from'), value: x.from },
    { label: tr('templates.subject'), value: x.subject },
  ].filter((i) => !!i.value);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <RefreshControl tintColor={t.muted} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />
        }>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pill
              label={tr(`templates.status.${published ? 'published' : 'draft'}`)}
              fg={published ? t.ok : t.neutral}
              bg={published ? t.okBg : t.fill}
            />
            {x.has_unpublished_versions && published && (
              <Pill label={tr('templates.unpublished')} fg={t.warn} bg={t.warnBg} />
            )}
          </View>
          <Text variant="detailTitle" accessibilityRole="header">
            {x.name}
          </Text>
          <Text variant="secondary" muted>
            {[x.alias, editedLabel(tr, x.updated_at)].filter(Boolean).join(' · ')}
          </Text>
        </View>

        {info.length > 0 && (
          <Group>
            {info.map((i, n) => (
              <Row key={i.label} label={i.label} meta={i.value ?? undefined} last={n === info.length - 1} />
            ))}
          </Group>
        )}

        <Segmented<Tab>
          stretch
          value={tab}
          onChange={setTab}
          options={[
            { value: 'variables', label: vars.length ? tr('templates.variables', { count: vars.length }) : tr('templates.variablesTab') },
            { value: 'html', label: 'HTML' },
          ]}
        />

        {tab === 'variables' ? (
          vars.length === 0 ? (
            <Text muted>{tr('templates.noVariables')}</Text>
          ) : (
            <View style={{ gap: 10 }}>
              <Group>
                {vars.map((v, n) => (
                  <View
                    key={v.id ?? v.key}
                    style={[
                      styles.var,
                      n < vars.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                    ]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ fontFamily: fonts.mono, fontSize: 13 }}>{`{{{${v.key}}}}`}</Text>
                      <Text variant="caption" muted>
                        {v.fallback_value != null && v.fallback_value !== ''
                          ? tr('templates.fallback', { value: String(v.fallback_value) })
                          : tr('templates.noFallback')}
                      </Text>
                    </View>
                    <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
                      {v.type}
                    </Text>
                  </View>
                ))}
              </Group>
              <Text variant="secondary" muted style={{ lineHeight: 19 }}>
                {tr('templates.variablesNote')}
              </Text>
            </View>
          )
        ) : (
          <View style={[styles.code, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text selectable style={{ fontFamily: fonts.mono, fontSize: 11, lineHeight: 17 }}>
              {(x.html ?? '').slice(0, 20_000) || '—'}
            </Text>
          </View>
        )}

        {!!x.html && (
          <View style={{ flexDirection: 'row' }}>
            <Button
              label={tr('templates.preview')}
              kind="secondary"
              onPress={() => router.push({ pathname: '/email/rendered', params: { id: x.id, kind: 'template' } })}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  var: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  code: { borderWidth: 1, borderRadius: radius.card, padding: 14 },
});
