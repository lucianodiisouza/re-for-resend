import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ClipboardPaste, FileCode, Maximize2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Field } from '@/components/form';
import { Text } from '@/components/text';
import { Segmented } from '@/components/ui';
import { track } from '@/lib/analytics';
import { setPreview } from '@/lib/preview';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

type Tab = 'code' | 'preview';

// The one HTML field of email, broadcast and template forms: typed or pasted as code (mono), pasted
// from the clipboard, imported from a .html file in Files, and checked in a Preview tab.
export function HtmlField({
  value,
  onChange,
  subject = '',
  label = 'HTML',
  hint,
  error,
}: {
  value: string;
  onChange: (html: string) => void;
  subject?: string;
  label?: string;
  hint?: string;
  error?: string | null;
}) {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const [tab, setTab] = useState<Tab>('code');
  const empty = !value.trim();
  const lines = empty ? 0 : value.split('\n').length;

  // Replacing what is there asks first: a long HTML is easy to lose with one tap.
  const put = (html: string) => {
    if (empty) return onChange(html);
    Alert.alert(tr('htmlField.replaceTitle'), tr('htmlField.replaceBody'), [
      { text: tr('form.cancel'), style: 'cancel' },
      { text: tr('htmlField.replace'), style: 'destructive', onPress: () => onChange(html) },
    ]);
  };

  const paste = async () => {
    const s = await Clipboard.getStringAsync();
    if (!s.trim()) return Alert.alert(tr('htmlField.clipboardEmpty'));
    track('html_pasted');
    put(s);
  };

  const importFile = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: ['text/html', 'application/xhtml+xml', 'text/plain'],
        copyToCacheDirectory: true,
      });
      if (r.canceled) return;
      const s = await new File(r.assets[0].uri).text();
      if (!s.trim()) return Alert.alert(tr('htmlField.fileEmpty'));
      track('html_imported');
      put(s);
    } catch (e) {
      Alert.alert(tr('htmlField.importError'), e instanceof Error ? e.message : undefined);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.head}>
        <Text variant="section" style={{ flex: 1 }}>
          {label}
        </Text>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'code', label: tr('htmlField.code') },
            { value: 'preview', label: tr('htmlField.preview') },
          ]}
        />
      </View>
      {tab === 'code' ? (
        <>
          <Field
            label=""
            accessibilityLabel={label}
            value={value}
            onChangeText={onChange}
            multiline
            mono
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            placeholder={tr('common.ph.html')}
            error={error}
            hint={hint}
            style={{ minHeight: 220, fontSize: 13, lineHeight: 19 }}
          />
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={paste} style={styles.action}>
              <ClipboardPaste size={18} color={t.text} strokeWidth={2} />
              <Text variant="bodyMedium">{tr('htmlField.paste')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={importFile} style={styles.action}>
              <FileCode size={18} color={t.text} strokeWidth={2} />
              <Text variant="bodyMedium">{tr('htmlField.import')}</Text>
            </Pressable>
            {lines > 0 && (
              <Text variant="caption" muted style={{ fontFamily: fonts.mono, marginLeft: 'auto' }}>
                {tr('htmlField.lines', { count: lines })}
              </Text>
            )}
          </View>
        </>
      ) : empty ? (
        <View style={[styles.preview, styles.center, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text muted>{tr('htmlField.nothing')}</Text>
        </View>
      ) : (
        <>
          <View style={[styles.preview, { borderColor: t.border }]}>
            {/* Email HTML is untrusted: no JavaScript, links open outside. White like a mail client. */}
            <WebView
              originWhitelist={['about:blank']}
              source={{
                html: `<meta name="viewport" content="width=device-width, initial-scale=1">${value}`,
                baseUrl: 'about:blank',
              }}
              javaScriptEnabled={false}
              style={{ flex: 1, backgroundColor: '#FFFFFF' }}
              onShouldStartLoadWithRequest={(req) => {
                if (req.url.startsWith('about:')) return true;
                if (/^https?:/i.test(req.url)) WebBrowser.openBrowserAsync(req.url);
                return false;
              }}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setPreview(value, subject);
              router.push({ pathname: '/email/rendered', params: { id: 'draft', kind: 'draft' } });
            }}
            style={styles.action}>
            <Maximize2 size={18} color={t.text} strokeWidth={2} />
            <Text variant="bodyMedium">{tr('htmlField.fullScreen')}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 20, flexWrap: 'wrap' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  preview: { height: 420, borderWidth: 1, borderRadius: radius.input, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
