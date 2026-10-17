import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { authenticate, canUseBiometrics, useLockPref } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';
import { brand, fonts } from '@/theme/tokens';

// After this long in the background the app locks again; quick app switches do not.
const GRACE_MS = 60_000;

// Covers the app until the owner authenticates, when "Abrir com Face ID" is on (reference: lt-FaceIDLock).
export function LockGate() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const on = useLockPref('lock.open');
  const [unlocked, setUnlocked] = useState(false);
  const locked = on && !unlocked;
  const leftAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    // A device without biometrics enrolled cannot be locked out of the app.
    if (!(await canUseBiometrics()) || (await authenticate(tr('lock.prompt')))) setUnlocked(true);
  }, [tr]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt.current = Date.now();
      if (s === 'active' && leftAt.current && Date.now() - leftAt.current > GRACE_MS) setUnlocked(false);
    });
    return () => sub.remove();
  }, []);

  if (!locked) return null;
  return (
    // Asks as soon as the cover appears, so most of the time it is only seen for an instant.
    <View onLayout={() => void unlock()} style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: t.bg }]}>
      <View style={styles.icon}>
        <Text style={styles.word} color={brand.white}>
          re
          <Text style={styles.word} color={brand.lime}>
            :
          </Text>
        </Text>
      </View>
      <View style={{ gap: 6, alignItems: 'center' }}>
        <Text variant="header">{tr('lock.title')}</Text>
        <Text variant="secondary" muted style={{ textAlign: 'center' }}>
          {tr('lock.body')}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignSelf: 'stretch' }}>
        <Button label={tr('lock.unlock')} onPress={unlock} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 28, paddingHorizontal: 32, zIndex: 20 },
  icon: {
    width: 88,
    height: 88,
    borderRadius: 20,
    backgroundColor: brand.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  word: { fontFamily: fonts.bold, fontSize: 34, letterSpacing: -1.7 },
});
