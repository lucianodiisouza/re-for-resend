import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { brand, fonts } from '@/theme/tokens';

// Animated splash (reference: design/lt-SplashAnim, without the icon tile: only the characters animate).
// Starts on a frame identical to the native splash (the dark background, empty), then: "re" rises, the
// two dots drop one after the other, ":" pulses once, the wordmark grows and fades, revealing the app.
// ~2.9 s. Reduced motion: a short fade. The background stays dark in both themes, like the native splash.

// Same as the native splash background (app.json, expo-splash-screen).
const SPLASH_BG = '#0B0B0C';

const out = Easing.bezier(0.2, 0.8, 0.2, 1);
const springy = Easing.bezier(0.3, 1.4, 0.5, 1);

export function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion();

  const iconScale = useSharedValue(1);
  const iconOpacity = useSharedValue(1);
  const word = useSharedValue(reduced ? 1 : 0);
  const dot1 = useSharedValue(reduced ? 1 : 0);
  const dot2 = useSharedValue(reduced ? 1 : 0);
  const pulse1 = useSharedValue(1);
  const pulse2 = useSharedValue(1);
  const overlay = useSharedValue(1);

  useEffect(() => {
    SplashScreen.hideAsync();
    const finish = () => {
      'worklet';
      scheduleOnRN(onDone);
    };

    if (reduced) {
      overlay.value = withDelay(
        300,
        withTiming(0, { duration: 250 }, (ok) => ok && finish()),
      );
      return;
    }

    word.value = withDelay(350, withTiming(1, { duration: 450, easing: out }));
    dot1.value = withDelay(830, withTiming(1, { duration: 380, easing: springy }));
    dot2.value = withDelay(990, withTiming(1, { duration: 380, easing: springy }));
    const beat = () => withSequence(withTiming(1.55, { duration: 190 }), withTiming(1, { duration: 190 }));
    pulse1.value = withDelay(1500, beat());
    pulse2.value = withDelay(1570, beat());
    iconScale.value = withDelay(2370, withTiming(1.9, { duration: 510, easing: out }));
    iconOpacity.value = withDelay(2370, withTiming(0, { duration: 510, easing: out }));
    overlay.value = withDelay(
      2500,
      withTiming(0, { duration: 450 }, (ok) => ok && finish()),
    );
    // runs once on mount: the timeline is fixed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const iconStyle = useAnimatedStyle(() => ({ opacity: iconOpacity.value, transform: [{ scale: iconScale.value }] }));
  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.value,
    transform: [{ translateY: (1 - word.value) * 10 }],
  }));
  const dot1Style = useAnimatedStyle(() => ({
    opacity: Math.min(1, dot1.value * 2),
    transform: [{ translateY: (1 - dot1.value) * -26 }, { scale: pulse1.value }],
  }));
  const dot2Style = useAnimatedStyle(() => ({
    opacity: Math.min(1, dot2.value * 2),
    transform: [{ translateY: (1 - dot2.value) * -26 }, { scale: pulse2.value }],
  }));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.value }));

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.center, overlayStyle]}>
      <Animated.View style={[styles.mark, iconStyle]}>
        <Animated.Text style={[styles.word, wordStyle]}>re</Animated.Text>
        <View style={styles.dots}>
          <Animated.View style={[styles.dot, dot1Style]} />
          <Animated.View style={[styles.dot, dot2Style]} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', zIndex: 10, backgroundColor: SPLASH_BG },
  mark: {
    width: 112,
    height: 112,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingBottom: 38,
    gap: 3,
  },
  word: {
    fontFamily: fonts.bold,
    fontSize: 44,
    lineHeight: 36,
    letterSpacing: -2.2,
    color: brand.white,
    includeFontPadding: false,
  },
  // RN places the glyphs higher in a line box shorter than the font than CSS does: the baseline sits ~14pt
  // above the box bottom, so the dots are lifted to rest on it, as in lt-SplashAnim.
  dots: { gap: 15, paddingBottom: 14 },
  dot: { width: 8, height: 8, borderRadius: 2, backgroundColor: brand.lime },
});
