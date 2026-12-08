import { useQueryClient } from '@tanstack/react-query';
import { Gauge, WifiOff } from 'lucide-react-native';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { netStore } from '@/api/client';
import { Text } from '@/components/text';
import { formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// System state at the top of the screen (reference: st-Feedback, banners). Neither can be closed:
// both clear themselves when the network answers or the pause ends.
export function SystemBanner() {
  const net = useSyncExternalStore(netStore.subscribe, netStore.get);
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const paused = net.pausedUntil > now;

  // Ticks the countdown while paused.
  useEffect(() => {
    if (net.pausedUntil <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [net.pausedUntil]);

  // While offline, the screens on display retry every 15 s; a failed request costs nothing offline.
  // Only stale queries, and infinite lists refetch their first page only (lib/query.ts), so coming
  // back online costs one request per list on display, not one per page scrolled.
  useEffect(() => {
    if (!net.offline) return;
    const timer = setInterval(() => void qc.refetchQueries({ type: 'active', stale: true }), 15_000);
    return () => clearInterval(timer);
  }, [net.offline, qc]);

  if (!net.offline && !paused) return null;
  const offline = net.offline;
  const Icon = offline ? WifiOff : Gauge;
  const secs = Math.max(1, Math.ceil((net.pausedUntil - now) / 1000));

  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        {
          top: insets.top + 4,
          backgroundColor: offline ? t.surface : t.warnBg,
          borderColor: offline ? t.border : t.warnBg,
        },
      ]}>
      <Icon size={16} color={offline ? t.text : t.warn} strokeWidth={2} />
      <Text variant="secondary" color={offline ? t.text : t.warn} style={{ flex: 1 }}>
        {offline ? (
          net.lastOk ? (
            <>
              {tr('banner.offlineSince')}
              <Text variant="secondary" style={{ fontFamily: fonts.mono }}>
                {formatTime(net.lastOk)}
              </Text>
              .
            </>
          ) : (
            tr('banner.offline')
          )
        ) : (
          <>
            {tr('banner.rateLimited')}
            <Text variant="secondary" color={t.warn} style={{ fontFamily: fonts.mono }}>
              {`${secs} s`}
            </Text>
            .
          </>
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
});
