import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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

// Geist Bold metrics (units per em): ascent 1005, descent 295; the ":" dots span 0–163 and 346–509 above
// the baseline. The clip line goes through the middle of the gap between them, and each dot pulses around
// its own center.
const SIZE = 44;
const em = (units: number) => (units / 1000) * SIZE;
const BASELINE = em(1005);
const SPLIT = BASELINE - em(255);
const UPPER_CENTER = BASELINE - em(427);
const LOWER_CENTER = BASELINE - em(82);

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
        {/* The dots are the font's own ":" so they sit on the same baseline as "re", like every other
            wordmark in the app. Two copies, each clipped to one dot, so they can drop separately. */}
        <View>
          <Text style={[styles.word, styles.colon, { opacity: 0 }]}>:</Text>
          <Animated.View style={[styles.upper, dot1Style]}>
            <Text style={[styles.word, styles.colon]}>:</Text>
          </Animated.View>
          <Animated.View style={[styles.lower, dot2Style]}>
            <Text style={[styles.word, styles.colon, { marginTop: -SPLIT }]}>:</Text>
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', zIndex: 10, backgroundColor: SPLASH_BG },
  mark: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  // Natural line height (no lineHeight), so both texts share the font's own box and baseline.
  word: {
    fontFamily: fonts.bold,
    fontSize: SIZE,
    letterSpacing: -0.05 * SIZE,
    color: brand.white,
    includeFontPadding: false,
  },
  colon: { color: brand.lime, letterSpacing: 0 },
  upper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: SPLIT,
    overflow: 'hidden',
    transformOrigin: ['50%', UPPER_CENTER, 0],
  },
  lower: {
    position: 'absolute',
    top: SPLIT,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    transformOrigin: ['50%', LOWER_CENTER - SPLIT, 0],
  },
});
