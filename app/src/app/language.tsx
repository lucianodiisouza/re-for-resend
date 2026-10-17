import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Group, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { languages, setLanguage, systemLang, useLang, useLangPref, type LangPref } from '@/i18n';
import { formatNumber, formatPercent } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

// Reference: lt-Language. Switches live; the relay hears about it through PushBridge.
export default function Language() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const pref = useLangPref();
  const lang = useLang();
  const name = (code: string) => languages.find((l) => l.code === code)?.label ?? code;

  const options: { value: LangPref; label: string; sub: string }[] = [
    { value: 'system', label: tr('language.system'), sub: name(systemLang()) },
    ...languages.map((l) => ({
      value: l.code as LangPref,
      label: l.label,
      sub: lang === l.code ? tr('language.current') : tr(`language.name.${l.code}`),
    })),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <Text variant="screenTitle" accessibilityRole="header">
          {tr('language.title')}
        </Text>
        <Group title={tr('language.section')}>
          {options.map((o, n) => {
            const on = pref === o.value;
            return (
              <Pressable
                key={o.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setLanguage(o.value)}
                style={({ pressed }) => [
                  styles.option,
                  n < options.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
                  pressed && { opacity: 0.6 },
                ]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>{o.label}</Text>
                  <Text variant="caption" muted>
                    {o.sub}
                  </Text>
                </View>
                <View
                  style={[
                    styles.ring,
                    { borderColor: on ? t.priBg : t.border, backgroundColor: on ? t.priBg : 'transparent' },
                  ]}>
                  {on && <View style={[styles.dot, { backgroundColor: t.priFg }]} />}
                </View>
              </Pressable>
            );
          })}
        </Group>
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text>{tr('language.pushTitle')}</Text>
          <Text variant="secondary" muted style={{ lineHeight: 19 }}>
            {tr('language.pushSub')}
          </Text>
        </View>
        <Text variant="caption" muted>
          {tr('language.note')}{' '}
          <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {`${formatNumber(12480, lang)} · ${formatPercent(0.986, { locale: lang })}`}
          </Text>
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 6 },
});
