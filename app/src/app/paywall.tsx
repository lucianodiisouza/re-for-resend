import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import {
  BellRing,
  Check,
  LayoutGrid,
  MessageSquareReply,
  Mic,
  Smartphone,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '@/components/controls';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { fallbackPrice, usePro } from '@/features/pro';
import { buyPro, proPrice, restorePro, storeAvailable, StoreError } from '@/lib/store';
import { useTheme } from '@/theme/theme';
import { brand, fonts, radius } from '@/theme/tokens';

// What Pro adds. `soon` marks what is not built yet, so the paywall never sells something missing.
const FEATURES: { key: string; icon: LucideIcon; soon?: boolean }[] = [
  { key: 'rules', icon: BellRing },
  { key: 'teams', icon: Users },
  { key: 'widgets', icon: LayoutGrid },
  { key: 'actions', icon: MessageSquareReply },
  { key: 'siri', icon: Mic },
  { key: 'icons', icon: Smartphone },
  // Siri and Shortcuts are iOS only.
].filter((f) => f.key !== 'siri' || Platform.OS === 'ios');

export default function Paywall() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const pro = usePro();
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const price = useQuery({ queryKey: ['pro-price'], staleTime: Infinity, queryFn: proPrice });
  const fb = fallbackPrice();
  const now = price.data ?? fb.now;

  const fail = (e: unknown) => {
    if (e instanceof StoreError && e.code === 'cancelled') return;
    Alert.alert(
      tr('paywall.errorTitle'),
      e instanceof StoreError && e.code === 'unavailable'
        ? tr('paywall.unavailable')
        : e instanceof StoreError && e.code === 'rejected'
          ? tr('paywall.rejected')
          : tr('paywall.error'),
    );
  };

  const buy = async () => {
    setBusy('buy');
    try {
      await buyPro();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy('restore');
    try {
      if (!(await restorePro())) Alert.alert(tr('paywall.nothingToRestore'));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const owned = pro.kind === 'pro';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: Platform.OS === 'ios' ? 0 : insets.top }}>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          hitSlop={8}
          style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text color={t.muted}>{owned ? tr('paywall.close') : tr('paywall.notNow')}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <View style={[styles.icon, { borderColor: t.border }]}>
          <Text style={styles.word} color={brand.white}>
            re
            <Text style={styles.word} color={brand.lime}>
              :
            </Text>
          </Text>
        </View>
        <View style={{ gap: 6, alignItems: 'center' }}>
          <Text variant="screenTitle" accessibilityRole="header" style={{ textAlign: 'center' }}>
            {owned ? tr('paywall.ownedTitle') : 're: Pro'}
          </Text>
          <Text muted style={{ textAlign: 'center' }}>
            {owned ? tr('paywall.ownedBody') : tr('paywall.subtitle')}
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          {FEATURES.map((f, n) => (
            <View
              key={f.key}
              style={[
                styles.feature,
                n < FEATURES.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
              ]}>
              <View style={[styles.fIcon, { backgroundColor: t.fill }]}>
                {owned && !f.soon ? (
                  <Check size={16} color={t.ok} strokeWidth={2.4} />
                ) : (
                  <f.icon size={16} color={t.text} strokeWidth={2} />
                )}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyMedium">{tr(`paywall.feature.${f.key}.title`)}</Text>
                <Text variant="secondary" muted>
                  {tr(`paywall.feature.${f.key}.sub`)}
                </Text>
              </View>
              {f.soon && <Pill label={tr('more.soon')} fg={t.neutral} bg={t.fill} />}
            </View>
          ))}
        </View>

        {owned ? (
          <View style={{ flexDirection: 'row' }}>
            <Button label={tr('paywall.back')} onPress={() => router.back()} />
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <View style={styles.price}>
              <Text style={{ fontFamily: fonts.monoMedium, fontSize: 34 }}>{now}</Text>
              {!price.data && (
                <Text muted style={{ textDecorationLine: 'line-through', fontFamily: fonts.mono }}>
                  {fb.was}
                </Text>
              )}
            </View>
            <Text variant="caption" muted style={{ textAlign: 'center' }}>
              {tr('paywall.launch')}
            </Text>
            <View style={{ flexDirection: 'row' }}>
              {busy === 'buy' ? (
                <View style={styles.busy}>
                  <ActivityIndicator color={t.muted} />
                </View>
              ) : (
                <Button label={tr('paywall.buy')} onPress={buy} />
              )}
            </View>
            <Pressable accessibilityRole="button" onPress={restore} disabled={!!busy} style={styles.restore}>
              {busy === 'restore' ? <ActivityIndicator color={t.muted} /> : <Text>{tr('paywall.restore')}</Text>}
            </Pressable>
            {!storeAvailable() && (
              <Text variant="caption" color={t.warn} style={{ textAlign: 'center' }}>
                {tr('paywall.unavailable')}
              </Text>
            )}
            <Text variant="caption" muted style={{ textAlign: 'center', lineHeight: 18 }}>
              {tr(Platform.OS === 'ios' ? 'paywall.footIos' : 'paywall.footAndroid')}
              {'\n'}
              {tr('paywall.free')}
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingHorizontal: 20, paddingTop: 8 },
  body: { paddingHorizontal: 20, paddingTop: 8, gap: 20, alignItems: 'stretch' },
  icon: {
    alignSelf: 'center',
    width: 76,
    height: 76,
    borderRadius: 18,
    backgroundColor: brand.ink,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  word: { fontFamily: fonts.bold, fontSize: 30, letterSpacing: -1.5 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  fIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  price: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 10 },
  busy: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  restore: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
