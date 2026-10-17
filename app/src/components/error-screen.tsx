import * as WebBrowser from 'expo-web-browser';
import { CircleAlert, WifiOff } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { track } from '@/lib/analytics';
import { formatTime } from '@/lib/format';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

const STATUS_URL = 'https://resend-status.com';

// When a screen has nothing to show because its main request failed (reference: lt-ErrorFull).
// Says whose fault it is, when it last tried, and the request that failed.
export function ErrorScreen({
  title,
  error,
  failedAt,
  onRetry,
  inline,
}: {
  title: string;
  error: unknown;
  failedAt?: number;
  onRetry: () => void;
  inline?: boolean; // inside a screen that already scrolls and pads, e.g. under the Overview header
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const e = error instanceof ApiError ? error : null;
  const kind = !e
    ? 'other'
    : e.status === 0
      ? 'network'
      : e.status === 429
        ? 'rate'
        : e.status >= 500
          ? 'server'
          : e.status === 404
            ? 'missing'
            : 'other';
  const Icon = kind === 'network' ? WifiOff : CircleAlert;
  const status = e?.status ?? null;
  useEffect(() => {
    track('error_screen_viewed', { kind, status, inline: !!inline });
  }, [kind, status, inline]);
  const body =
    kind === 'other' ? (error instanceof Error ? error.message : tr('errorScreen.other')) : tr(`errorScreen.${kind}`);

  return (
    <Wrap inline={inline}>
      <View style={[styles.icon, { backgroundColor: kind === 'network' ? t.fill : t.warnBg }]}>
        <Icon size={22} color={kind === 'network' ? t.text : t.warn} strokeWidth={2} />
      </View>
      <View style={{ gap: 8 }}>
        <Text variant="header" accessibilityRole="header">
          {title}
        </Text>
        <Text muted style={{ lineHeight: 22 }}>
          {body}
          {!!failedAt && ` ${tr('errorScreen.lastTry', { time: formatTime(failedAt) })}`}
        </Text>
      </View>
      {!!e && e.status > 0 && (
        <View style={[styles.code, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text sensitive selectable variant="caption" muted style={{ fontFamily: fonts.mono }}>
            {[`${e.method} ${e.path}`, e.status, e.code].filter(Boolean).join(' · ')}
          </Text>
        </View>
      )}
      <View style={{ gap: 10 }}>
        <Button
          label={tr('errorScreen.retry')}
          onPress={() => {
            track('error_retry', { kind });
            onRetry();
          }}
        />
        {(kind === 'server' || kind === 'rate') && (
          <Button
            label={tr('errorScreen.status')}
            kind="secondary"
            onPress={() => {
              track('link_opened', { target: 'resend_status' });
              WebBrowser.openBrowserAsync(STATUS_URL);
            }}
          />
        )}
      </View>
    </Wrap>
  );
}

function Wrap({ inline, children }: { inline?: boolean; children: ReactNode }) {
  return inline ? (
    <View style={{ gap: 20 }}>{children}</View>
  ) : (
    <ScrollView contentContainerStyle={styles.body}>{children}</ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 32, paddingBottom: 32, gap: 20 },
  icon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  code: { borderWidth: 1, borderRadius: radius.input, paddingHorizontal: 12, paddingVertical: 10 },
});
