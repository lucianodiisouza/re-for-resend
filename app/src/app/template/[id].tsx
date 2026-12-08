import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '@/components/controls';
import { Group, Row, TopBar } from '@/components/list';
import { ErrorScreen } from '@/components/error-screen';
import { SkeletonDetail } from '@/components/skeleton';
import { Text } from '@/components/text';
import { Button, Segmented } from '@/components/ui';
import { PullRefresh } from '@/components/pull-refresh';
import { useDeleteTemplate, useDuplicateTemplate, usePublishTemplate } from '@/features/actions';
import { editedLabel, useTemplate } from '@/features/audience';
import { guard } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

type Tab = 'variables' | 'html';

export default function TemplateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useTemplate(id);
  const publish = usePublishTemplate();
  const dup = useDuplicateTemplate();
  const del = useDeleteTemplate();
  const [tab, setTab] = useState<Tab>('variables');
  const x = q.data;

  if (!x) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar />
        {q.isError ? (
          <ErrorScreen
            title={tr('templates.loadError')}
            error={q.error}
            failedAt={q.errorUpdatedAt}
            onRetry={() => q.refetch()}
          />
        ) : (
          <SkeletonDetail />
        )}
      </View>
    );
  }

  const published = x.status === 'published';
  const fail = (e: Error) => Alert.alert(tr('templates.actionError'), e.message);

  // Publishing makes the current version the one every send uses from now on.
  const confirmPublish = () =>
    Alert.alert(tr('templates.publishTitle', { name: x.name }), tr('templates.publishBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      { text: tr('templates.publish'), onPress: () => publish.mutate(x.id, { onError: fail }) },
    ]);

  const doDuplicate = () =>
    dup.mutate(x.id, {
      onSuccess: (r) => router.replace({ pathname: '/template/[id]', params: { id: r.id } }),
      onError: fail,
    });

  // Code that sends with this template's id or alias starts failing, so it confirms with Face ID.
  const confirmDelete = () =>
    Alert.alert(tr('templates.deleteTitle', { name: x.name }), tr('templates.deleteBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      {
        text: tr('templates.delete'),
        style: 'destructive',
        onPress: async () =>
          (await guard(tr('lock.confirm'))) && del.mutate(x.id, { onSuccess: () => router.back(), onError: fail }),
      },
    ]);
  const vars = x.variables ?? [];
  const info = [
    { label: tr('templates.from'), value: x.from },
    { label: tr('templates.subject'), value: x.subject },
    {
      label: tr('tplEdit.replyTo'),
      value: (Array.isArray(x.reply_to) ? x.reply_to : [x.reply_to]).filter(Boolean).join(', '),
    },
  ].filter((i) => !!i.value);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<PullRefresh onRefresh={() => q.refetch()} />}>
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
          <Text variant="detailTitle" sensitive accessibilityRole="header">
            {x.name}
          </Text>
          <Text variant="secondary" sensitive muted>
            {[x.alias, editedLabel(tr, x.updated_at)].filter(Boolean).join(' · ')}
          </Text>
        </View>

        {info.length > 0 && (
          <Group>
            {info.map((i, n) => (
              <Row
                key={i.label}
                label={i.label}
                meta={i.value ?? undefined}
                sensitive="meta"
                last={n === info.length - 1}
              />
            ))}
          </Group>
        )}

        <Segmented<Tab>
          stretch
          value={tab}
          onChange={setTab}
          options={[
            {
              value: 'variables',
              label: vars.length ? tr('templates.variables', { count: vars.length }) : tr('templates.variablesTab'),
            },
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
                      <Text variant="caption" sensitive muted>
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
            <Text sensitive selectable style={{ fontFamily: fonts.mono, fontSize: 11, lineHeight: 17 }}>
              {(x.html ?? '').slice(0, 20_000) || '—'}
            </Text>
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            label={tr('tplEdit.edit')}
            kind="secondary"
            onPress={() => router.push({ pathname: '/new/template', params: { id: x.id } })}
          />
          <Button
            label={tr('tplTest.title')}
            kind="secondary"
            onPress={() => router.push({ pathname: '/new/template-test', params: { id: x.id } })}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {!!x.html && (
            <Button
              label={tr('templates.preview')}
              kind="secondary"
              onPress={() => router.push({ pathname: '/email/rendered', params: { id: x.id, kind: 'template' } })}
            />
          )}
          {(!published || x.has_unpublished_versions) && (
            <Button label={publish.isPending ? '…' : tr('templates.publish')} onPress={confirmPublish} />
          )}
        </View>
        <View style={styles.links}>
          <Pressable accessibilityRole="button" onPress={doDuplicate} disabled={dup.isPending} style={styles.link}>
            <Text>{dup.isPending ? '…' : tr('templates.duplicate')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.link}>
            <Text color={t.warn}>{tr('templates.delete')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  var: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  code: { borderWidth: 1, borderRadius: radius.card, padding: 14 },
});
