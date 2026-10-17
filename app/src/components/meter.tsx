import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/theme';

// A used / limit row with a bar (Visão geral > Cota, Uso da API). Without a limit it shows only what
// was used; from 80% on, the number and the bar turn to warning.
export function Meter({
  label,
  used,
  limit,
  note,
  last,
}: {
  label: string;
  used: number;
  limit: number | null;
  note?: string;
  last?: boolean;
}) {
  const { t } = useTheme();
  const share = limit ? Math.min(1, used / limit) : null;
  const hot = share != null && share >= 0.8;
  return (
    <View
      style={[styles.meter, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.divider }]}
      accessible
      accessibilityLabel={`${label}: ${formatNumber(used)}${limit ? ` / ${formatNumber(limit)}` : ''}${note ? `. ${note}` : ''}`}>
      <View style={styles.between}>
        <Text style={{ flexShrink: 1 }} numberOfLines={1}>
          {label}
        </Text>
        <Text variant="data" color={hot ? t.warn : t.text}>
          {formatNumber(used)}
          {limit != null && <Text variant="data" muted>{` / ${formatNumber(limit)}`}</Text>}
        </Text>
      </View>
      {share != null && (
        <View style={[styles.track, { backgroundColor: t.fill }]}>
          <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: hot ? t.warn : t.hi }]} />
        </View>
      )}
      {!!note && (
        <Text variant="caption" muted>
          {note}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  meter: { paddingVertical: 12, gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
