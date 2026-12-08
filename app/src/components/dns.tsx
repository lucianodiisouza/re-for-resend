import * as Clipboard from 'expo-clipboard';
import { Check, Copy } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import type { DnsRecord, Domain } from '@/api/resend';
import { Text } from '@/components/text';
import { domainColors } from '@/features/domains';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';
import { track } from '@/lib/analytics';

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  return {
    copied,
    copy: async (key: string, value: string) => {
      track('copied', { what: 'dns_record' });
      await Clipboard.setStringAsync(value);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    },
  };
}

function CopyButton({ done, label, onPress }: { done: boolean; label: string; onPress: () => void }) {
  const { t } = useTheme();
  const Icon = done ? Check : Copy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.copy, { backgroundColor: pressed ? t.fill : t.bg, borderColor: t.border }]}>
      <Icon size={16} color={done ? t.ok : t.text} strokeWidth={2} />
    </Pressable>
  );
}

// Compact row for the domain list: type, name, status and a button that copies the value.
export function RecordRow({ r }: { r: DnsRecord }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const { copied, copy } = useCopy();
  const c = domainColors(t, r.status);
  return (
    <View style={[styles.row, { borderColor: t.divider }]}>
      <Text variant="caption" muted style={{ fontFamily: fonts.mono, fontSize: 11, minWidth: 44 }}>
        {r.type}
      </Text>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="data" numberOfLines={1} sensitive>
          {r.name}
          {r.type === 'TXT' && r.record !== 'DKIM' ? ` (${r.record})` : ''}
        </Text>
        <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.medium }}>
          {tr(`domains.record.${r.status}`, { defaultValue: r.status })}
        </Text>
      </View>
      <CopyButton
        done={copied === 'v'}
        label={tr('domains.copyValue', { name: r.name })}
        onPress={() => copy('v', r.value)}
      />
    </View>
  );
}

// Full record for the domain screen: name and value both visible and copyable.
export function RecordCard({ r, last }: { r: DnsRecord; last?: boolean }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const { copied, copy } = useCopy();
  const c = domainColors(t, r.status);
  return (
    <View style={[styles.full, !last && { borderBottomWidth: 1, borderColor: t.divider }]}>
      <View style={styles.head}>
        <Text variant="body" style={{ fontFamily: fonts.semibold, fontSize: 14 }}>
          {r.record}
        </Text>
        <Text variant="caption" muted style={{ fontFamily: fonts.mono, fontSize: 11 }}>
          {r.type}
          {r.priority != null ? ` · ${tr('domains.priority')} ${r.priority}` : ''}
        </Text>
        <View style={[styles.pill, { backgroundColor: c.bg }]}>
          <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.medium }}>
            {tr(`domains.record.${r.status}`, { defaultValue: r.status })}
          </Text>
        </View>
      </View>
      <View style={styles.field}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="caption" muted>
            {tr('domains.name')}
          </Text>
          <Text variant="data" selectable sensitive>
            {r.name}
          </Text>
        </View>
        <CopyButton
          done={copied === 'n'}
          label={tr('domains.copyName', { name: r.name })}
          onPress={() => copy('n', r.name)}
        />
      </View>
      <View style={styles.field}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="caption" muted>
            {tr('domains.value')}
          </Text>
          <Text variant="data" muted numberOfLines={3} selectable sensitive>
            {r.value}
          </Text>
        </View>
        <CopyButton
          done={copied === 'v'}
          label={tr('domains.copyValue', { name: r.name })}
          onPress={() => copy('v', r.value)}
        />
      </View>
    </View>
  );
}

export function StatusPill({ status }: { status: Domain['status'] }) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const c = domainColors(t, status);
  return (
    <View style={[styles.statusPill, { backgroundColor: c.bg }]}>
      <Text variant="caption" color={c.fg} style={{ fontFamily: fonts.medium }}>
        {tr(`domains.status.${status}`, { defaultValue: status })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statusPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1 },
  copy: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  full: { paddingVertical: 12, gap: 10 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  pill: { marginLeft: 'auto', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
