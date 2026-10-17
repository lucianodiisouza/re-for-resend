import { router } from 'expo-router';
import { Check, Info } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pill } from '@/components/controls';
import { TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { toast } from '@/components/toast';
import { hasPro, usePro } from '@/features/pro';
import { track } from '@/lib/analytics';
import { APP_ICONS, canChangeIcon, setAppIcon, useAppIcon, type AppIcon } from '@/lib/app-icon';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Ajustes > Ícone do app (reference: lt-AppIcon). B and C are re: Pro; on the free plan they open the paywall.
export default function AppIconScreen() {
  const { t, scheme } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const pro = usePro();
  const unlocked = hasPro(pro);
  const icon = useAppIcon();

  const pick = async (key: AppIcon) => {
    if (key === icon) return;
    if (key !== 'A' && !unlocked) return router.push('/paywall');
    if (!canChangeIcon) return toast(tr('appIcon.unsupported'), { kind: 'warn' });
    try {
      await setAppIcon(key);
      track('app_icon_changed', { icon: key });
    } catch {
      toast(tr('appIcon.error'), { kind: 'warn' });
    }
  };

  const note = !canChangeIcon
    ? tr('appIcon.unsupported')
    : pro.kind === 'trial'
      ? tr('appIcon.trial', { count: pro.daysLeft })
      : pro.kind === 'free'
        ? tr('appIcon.free')
        : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text variant="screenTitle" accessibilityRole="header">
            {tr('appIcon.title')}
          </Text>
          <Pill label="Pro" fg={t.priFg} bg={t.priBg} />
        </View>
        <Text variant="secondary" muted style={{ marginTop: -4, lineHeight: 18 }}>
          {tr('appIcon.intro')}
        </Text>

        <View accessibilityRole="radiogroup" style={styles.grid}>
          {APP_ICONS.map((c) => {
            const on = c.key === icon;
            const label = `${c.key} · ${c.name}`;
            return (
              <Pressable
                key={c.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={c.key === 'A' ? `${label}, ${tr('appIcon.default')}` : `${label}, Pro`}
                onPress={() => pick(c.key)}
                style={({ pressed }) => [
                  styles.card,
                  { backgroundColor: t.surface, borderColor: on ? t.text : t.border },
                  pressed && { opacity: 0.7 },
                ]}>
                <Image
                  source={c.art}
                  accessibilityIgnoresInvertColors
                  style={[
                    styles.art,
                    // The ink tiles disappear into the dark background without an edge.
                    scheme === 'dark' && c.key !== 'B' && { borderWidth: 1, borderColor: t.border },
                  ]}
                />
                <View style={styles.caption}>
                  <Text variant="secondary" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
                    {label}
                  </Text>
                  {c.key === 'A' ? (
                    <Text variant="caption" muted>
                      {tr('appIcon.default')}
                    </Text>
                  ) : (
                    <Pill label="Pro" fg={t.priFg} bg={t.priBg} />
                  )}
                </View>
                {on && (
                  <View style={[styles.check, { backgroundColor: t.priBg }]}>
                    <Check size={12} color={t.priFg} strokeWidth={3} />
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {!!note && (
          <View style={[styles.note, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Info size={16} color={t.muted} strokeWidth={2} style={{ marginTop: 1 }} />
            <Text variant="secondary" muted style={{ flex: 1, lineHeight: 18 }}>
              {note}
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  grid: { flexDirection: 'row', gap: 10, marginTop: 4 },
  card: {
    flex: 1,
    borderWidth: 2,
    borderRadius: radius.card,
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 8,
  },
  art: { width: 80, height: 80, borderRadius: 18 },
  caption: { alignItems: 'center', gap: 4, minHeight: 42 },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: radius.card, padding: 14, marginTop: 4 },
});
