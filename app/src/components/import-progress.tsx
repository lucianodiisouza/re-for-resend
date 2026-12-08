import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';

// Thin bar for a running contact import: rows handled out of the file's total.
export function ImportBar({ ratio }: { ratio: number }) {
  const { t } = useTheme();
  return (
    <View style={[styles.track, { backgroundColor: t.fill }]}>
      <View style={[styles.fill, { backgroundColor: t.info, width: `${Math.round(ratio * 100)}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
});
