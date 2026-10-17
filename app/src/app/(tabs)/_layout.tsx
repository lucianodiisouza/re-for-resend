import { Tabs } from 'expo-router/js-tabs';

import { TabBar } from '@/components/tab-bar';
import { useTheme } from '@/theme/theme';

export default function TabsLayout() {
  const { t } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="emails" />
      <Tabs.Screen name="inbox" />
      <Tabs.Screen name="domains" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
