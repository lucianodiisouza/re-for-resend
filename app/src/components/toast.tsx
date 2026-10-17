import { Check, CircleAlert, X, type LucideIcon } from 'lucide-react-native';
import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';

import { Text } from '@/components/text';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// A toast confirms something the user did (reference: st-Feedback). Success fades on its own;
// an error stays until closed and can carry one action. Banners, for system state, are separate.

type Toast = {
  id: number;
  text: string;
  mono?: string; // a code or value shown in Geist Mono after the text, e.g. "422"
  sensitive?: boolean; // the mono value identifies something (an id): blurred in privacy mode
  kind: 'ok' | 'warn';
  icon?: LucideIcon;
  action?: { label: string; onPress: () => void };
  ms: number;
};

let current: Toast | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function toast(text: string, opts: Partial<Omit<Toast, 'id' | 'text'>> = {}) {
  const kind = opts.kind ?? 'ok';
  current = { id: ++seq, text, kind, ms: opts.ms ?? (kind === 'ok' ? 2500 : 0), ...opts };
  AccessibilityInfo.announceForAccessibility([text, opts.mono].filter(Boolean).join(' '));
  emit();
}

function dismiss(id: number) {
  if (current?.id !== id) return;
  current = null;
  emit();
}

const store = {
  get: () => current,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

// Mounted once at the root, above the tab bar. On iOS native modals sit above the root view, so the
// toast goes in a full-window overlay to show over them too (copying in the JSON sheet, for one).
export function ToastHost() {
  const x = useSyncExternalStore(store.subscribe, store.get);
  if (!x) return null;
  return Platform.OS === 'ios' ? (
    <FullWindowOverlay>
      <ToastView x={x} />
    </FullWindowOverlay>
  ) : (
    <ToastView x={x} />
  );
}

function ToastView({ x }: { x: Toast }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!x.ms) return;
    const timer = setTimeout(() => dismiss(x.id), x.ms);
    return () => clearTimeout(timer);
  }, [x]);

  const ok = x.kind === 'ok';
  const Icon = x.icon ?? (ok ? Check : CircleAlert);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 72 }]}>
      <Animated.View
        key={x.id}
        entering={reduced ? undefined : FadeInDown.duration(180)}
        exiting={reduced ? undefined : FadeOutDown.duration(160)}
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: t.surface, borderColor: t.border, shadowColor: '#000' }]}>
        <View style={[styles.icon, { backgroundColor: ok ? t.okBg : t.warnBg }]}>
          <Icon size={16} color={ok ? t.ok : t.warn} strokeWidth={2} />
        </View>
        <Text variant="secondary" style={{ flex: 1 }}>
          {x.text}
          {!!x.mono && (
            <Text variant="secondary" sensitive={x.sensitive} style={{ fontFamily: fonts.mono }}>{` ${x.mono}`}</Text>
          )}
        </Text>
        {!!x.action && (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              x.action!.onPress();
              dismiss(x.id);
            }}>
            <Text variant="secondary" style={{ fontFamily: fonts.semibold }}>
              {x.action.label}
            </Text>
          </Pressable>
        )}
        {!ok && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('common.close')}
            onPress={() => dismiss(x.id)}
            style={styles.close}>
            <X size={16} color={t.muted} strokeWidth={2} />
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingLeft: 12,
    paddingRight: 8,
    minHeight: 56,
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  icon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
