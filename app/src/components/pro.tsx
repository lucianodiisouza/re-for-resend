import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { fallbackPrice, usePro } from '@/features/pro';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const REMIND = 'pro.remindLater';
const today = () => new Date().toDateString();

// Last day of the trial: what stops tomorrow and the launch price, dismissible for the day
// (reference: lt-TrialEnding).
export function TrialEndingCard() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const pro = usePro();
  const [hidden, setHidden] = useState(() => prefs.get(REMIND) === today());
  if (pro.kind !== 'trial' || pro.daysLeft > 1 || hidden) return null;
  const price = fallbackPrice();
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Text variant="caption" style={{ fontFamily: fonts.monoMedium }}>
        {tr('pro.lastDayTag')}
      </Text>
      <Text variant="bodyMedium">{tr('pro.lastDayTitle')}</Text>
      <Text variant="secondary" muted style={{ lineHeight: 19 }}>
        {tr('pro.lastDayBody')}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <Button label={tr('pro.secure', { price: price.now })} onPress={() => router.push('/paywall')} />
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          prefs.set(REMIND, today());
          setHidden(true);
        }}
        style={styles.link}>
        <Text variant="secondary" muted>
          {tr('pro.remindLater')}
        </Text>
      </Pressable>
    </View>
  );
}

// After the trial, on the free plan (reference: lt-TrialEnded).
export function TrialEndedCard() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const pro = usePro();
  if (pro.kind !== 'free') return null;
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Text variant="bodyMedium">{tr('pro.endedTitle')}</Text>
      <Text variant="secondary" muted style={{ lineHeight: 19 }}>
        {tr('pro.endedBody')}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <Button label={tr('pro.see')} kind="secondary" onPress={() => router.push('/paywall')} />
      </View>
    </View>
  );
}

// "Pro · 5 dias" under the team name while the trial runs.
export function TrialTag() {
  const { t: tr } = useTranslation();
  const pro = usePro();
  if (pro.kind !== 'trial') return null;
  return (
    <Text variant="caption" muted style={{ fontFamily: fonts.mono }}>
      {tr('pro.trialTag', { count: pro.daysLeft })}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 10 },
  link: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
});
