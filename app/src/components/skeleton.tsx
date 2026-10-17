import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme/theme';
import { radius } from '@/theme/tokens';

// Placeholders shaped like the content that is coming (reference: lt-Skeleton). One shared pulse
// per block group; static when the system asks for reduced motion.

export function Pulse({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    o.value = withRepeat(withTiming(0.45, { duration: 800 }), -1, true);
    return () => cancelAnimation(o);
  }, [o, reduced]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  const { t: tr } = useTranslation();
  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={tr('common.loading')}
      style={[style, anim]}>
      {children}
    </Animated.View>
  );
}

export function Bone({ w, h = 12, r = 6, style }: { w: DimensionValue; h?: number; r?: number; style?: ViewStyle }) {
  const { t } = useTheme();
  return <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: t.fill }, style]} />;
}

// Widths vary so the rows read as text, and fade toward the bottom.
const W: [number, number, number][] = [
  [72, 54, 18],
  [58, 66, 22],
  [80, 48, 20],
  [64, 60, 16],
  [76, 52, 22],
  [52, 70, 18],
  [70, 44, 20],
  [60, 58, 16],
];

// `flush` drops the side margin for screens whose scroll view already pads the content. `still` skips
// the pulse, for a list inside a bigger placeholder that already pulses.
export function SkeletonList({ rows = 8, flush, still }: { rows?: number; flush?: boolean; still?: boolean }) {
  const { t } = useTheme();
  const list = W.slice(0, rows);
  const Wrap = still ? View : Pulse;
  return (
    <Wrap
      style={[styles.card, flush && { marginHorizontal: 0 }, { backgroundColor: t.surface, borderColor: t.border }]}>
      {list.map(([a, b, c], n) => (
        <View
          key={n}
          style={[
            styles.row,
            { opacity: 1 - n * 0.09 },
            n < list.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
          ]}>
          <View style={{ flex: 1, gap: 8 }}>
            <Bone w={`${a}%`} />
            <Bone w={`${b}%`} h={10} />
          </View>
          <Bone w={`${c}%`} h={10} />
        </View>
      ))}
    </Wrap>
  );
}

// Rows as tall as list.tsx `Row` (or `h`), for a card the caller already draws: label, then a short
// meta on the right; `dot` adds a leading swatch.
export function SkeletonRows({ rows = 1, h = 48, dot }: { rows?: number; h?: number; dot?: boolean }) {
  const { t } = useTheme();
  return (
    <Pulse>
      {W.slice(0, rows).map(([a, , c], n) => (
        <View
          key={n}
          style={[
            styles.line,
            { minHeight: h },
            n < rows - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider },
          ]}>
          {dot && <Bone w={12} h={12} r={6} />}
          <View style={{ flex: 1 }}>
            <Bone w={`${a}%`} />
          </View>
          <Bone w={`${c}%`} h={10} />
        </View>
      ))}
    </Pulse>
  );
}

// A form field (section label over an input) while the values it will hold load. Goes inside a Pulse.
export function SkeletonField({ h = 46 }: { h?: number }) {
  const { t } = useTheme();
  const tall = h > 46;
  return (
    <View style={{ gap: 6 }}>
      <Bone w={72} h={10} style={{ marginVertical: 3 }} />
      <View
        style={[
          styles.input,
          { height: h, backgroundColor: t.surface, borderColor: t.border },
          tall && { justifyContent: 'flex-start', paddingTop: 16 },
        ]}>
        <Bone w="55%" />
        {tall && <Bone w="80%" />}
        {tall && <Bone w="65%" />}
      </View>
    </View>
  );
}

// Detail screens: title, meta line, an info card and a block of rows.
export function SkeletonDetail() {
  const { t } = useTheme();
  const card = [styles.block, { backgroundColor: t.surface, borderColor: t.border }];
  return (
    <Pulse style={styles.detail}>
      <View style={{ gap: 10 }}>
        <Bone w={72} h={20} r={radius.chip} />
        <Bone w="70%" h={24} />
        <Bone w="45%" />
      </View>
      <View style={card}>
        <Bone w="80%" />
        <Bone w="60%" />
        <Bone w="70%" />
      </View>
      <View style={card}>
        <Bone w="50%" />
        <Bone w="85%" />
        <Bone w="65%" />
        <Bone w="75%" />
      </View>
    </Pulse>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14 },
  detail: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  block: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { borderWidth: 1, borderRadius: radius.input, paddingHorizontal: 14, justifyContent: 'center', gap: 10 },
});
