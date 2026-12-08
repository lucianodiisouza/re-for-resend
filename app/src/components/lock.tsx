import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Modal, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { authenticate, canUseBiometrics, useLockPref } from '@/lib/biometric';
import { useTheme } from '@/theme/theme';
import { brand, fonts } from '@/theme/tokens';

// After this long in the background the app locks again; quick app switches do not.
const GRACE_MS = 60_000;

// Covers the app until the owner authenticates, when "Abrir com Face ID" is on (reference: lt-FaceIDLock).
// It sits above native modal sheets too (an email open in a sheet stays hidden): on iOS a full-window
// overlay, since a Modal can't present over a sheet there; on Android a Modal, a window above the activity.
// While the app is inactive or in the background it shows a plain cover, so the app switcher shows nothing.
export function LockGate() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const on = useLockPref('lock.open');
  const [unlocked, setUnlocked] = useState(false);
  // Turning the switch on already asked for Face ID, so it doesn't lock (and ask again) right away.
  const [wasOn, setWasOn] = useState(on);
  if (on !== wasOn) {
    setWasOn(on);
    if (on) setUnlocked(true);
  }
  const [active, setActive] = useState(AppState.currentState === 'active');
  const locked = on && !unlocked;
  const leftAt = useRef<number | null>(null);
  const asking = useRef(false);

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      // A device without biometrics enrolled cannot be locked out of the app.
      if (!(await canUseBiometrics()) || (await authenticate(tr('lock.prompt')))) setUnlocked(true);
    } finally {
      asking.current = false;
    }
  }, [tr]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt.current = Date.now();
      if (s === 'active' && leftAt.current && Date.now() - leftAt.current > GRACE_MS) setUnlocked(false);
      if (s === 'active') leftAt.current = null;
      setActive(s === 'active');
    });
    return () => sub.remove();
  }, []);

  // Asks as soon as the lock shows in the foreground, so most of the time it is only seen for an instant.
  useEffect(() => {
    if (locked && active) void unlock();
  }, [locked, active, unlock]);

  // Any system sheet (Face ID included) makes the app inactive too, so the cover also shows behind it.
  const covered = on && !active;
  if (!locked && !covered) return null;
  const cover = (
    <View style={[styles.fill, styles.center, { backgroundColor: t.bg }]}>
      <View style={styles.icon}>
        <Text style={styles.word} color={brand.white}>
          re
          <Text style={styles.word} color={brand.lime}>
            :
          </Text>
        </Text>
      </View>
      {locked && active && (
        <>
          <View style={{ gap: 6, alignItems: 'center' }}>
            <Text variant="header">{tr('lock.title')}</Text>
            <Text variant="secondary" muted style={{ textAlign: 'center' }}>
              {tr('lock.body')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignSelf: 'stretch' }}>
            <Button label={tr('lock.unlock')} onPress={unlock} />
          </View>
        </>
      )}
    </View>
  );
  return Platform.OS === 'ios' ? (
    <FullWindowOverlay>{cover}</FullWindowOverlay>
  ) : (
    <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={() => {}}>
      {cover}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 28, paddingHorizontal: 32 },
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
