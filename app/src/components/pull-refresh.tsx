import { useState } from 'react';
import { RefreshControl, type RefreshControlProps } from 'react-native';

import { useTheme } from '@/theme/theme';

// Pull to refresh whose spinner shows only while the pull's own refresh runs. A query's isRefetching
// is also true for background refetches (focus, stale data), and that spinner pushed the content down
// every time a screen opened. Extra props (and children, on Android) pass through to RefreshControl.
export function PullRefresh({
  onRefresh,
  ...rest
}: Omit<RefreshControlProps, 'refreshing' | 'onRefresh'> & { onRefresh: () => unknown }) {
  const { t } = useTheme();
  const [pulling, setPulling] = useState(false);
  return (
    <RefreshControl
      tintColor={t.muted}
      {...rest}
      refreshing={pulling}
      onRefresh={async () => {
        setPulling(true);
        try {
          await onRefresh();
        } finally {
          setPulling(false);
        }
      }}
    />
  );
}
