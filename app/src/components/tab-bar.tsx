import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { ChartLine, Ellipsis, Globe, Inbox, Send, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { useTheme } from '@/theme/theme';

const items: Record<string, { icon: LucideIcon; label: string }> = {
  index: { icon: ChartLine, label: 'tabs.home' },
  emails: { icon: Send, label: 'tabs.emails' },
  inbox: { icon: Inbox, label: 'tabs.inbox' },
  domains: { icon: Globe, label: 'tabs.domains' },
  more: { icon: Ellipsis, label: 'tabs.more' },
};

// Own tab bar instead of the platform one: the design is identical on iOS and Android.
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { backgroundColor: t.surface, borderTopColor: t.border, paddingBottom: Math.max(insets.bottom, 8) },
      ]}>
      {state.routes.map((route, index) => {
        const item = items[route.name];
        if (!item) return null;
        const focused = state.index === index;
        const color = focused ? t.text : t.muted;
        const Icon = item.icon;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !e.defaultPrevented) navigateToTab(route.key);
            }}
            style={styles.item}>
            <Icon size={22} color={color} strokeWidth={1.8} />
            <Text variant="tab" color={color} numberOfLines={1}>
              {tr(item.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, paddingHorizontal: 8 },
  item: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 4 },
});
