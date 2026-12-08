import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ClipboardPaste, FileCode, Maximize2 } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { WebView } from 'react-native-webview';

import { Text } from '@/components/text';
import { Segmented } from '@/components/ui';
import { track } from '@/lib/analytics';
import { setPreview } from '@/lib/preview';
import { useTheme } from '@/theme/theme';
import type { Palette } from '@/theme/tokens';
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
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  subject?: string;
  label?: string;
  hint?: string;
  error?: string | null;
  placeholder?: string;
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
          <CodeInput
            label={label}
            value={value}
            onChange={onChange}
            placeholder={placeholder ?? tr('common.ph.html')}
            error={error}
          />
          {!!(error || hint) && (
            <Text variant="caption" color={error ? t.warn : t.muted}>
              {error || hint}
            </Text>
          )}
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

// ---- Code input: line numbers and simple highlighting ----
//
// Lines don't wrap, so each number sits beside its line; long lines scroll sideways. Past what stays
// smooth to restyle on every keystroke (very long lines or a big document) it falls back to plain,
// wrapped text without numbers.
const SIZE = 13;
const LINE = 19;
const CH = SIZE * 0.6; // Geist Mono advance: 600/1000 em
const PAD = 12;
const MAX_COLS = 400;
const MAX_HIGHLIGHT = 30_000;

type Span = { text: string; kind: 'plain' | 'tag' | 'attr' | 'string' | 'comment' | 'var' };

// Comments, {{{variables}}}, tag names, attribute names and quoted values (inside tags only).
const TOKEN =
  /(<!--[\s\S]*?(?:-->|$))|(\{\{\{?[^{}]*\}?\}\})|(<\/?[A-Za-z!][^\s>/]*)|(\/?>)|("[^"]*"?|'[^']*'?)|([A-Za-z_:@][-\w:.]*)(?=\s*=)/g;

export function highlight(src: string): Span[] {
  const out: Span[] = [];
  let at = 0;
  let inTag = false;
  const push = (text: string, kind: Span['kind']) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  for (const m of src.matchAll(TOKEN)) {
    const [all, comment, variable, open, close, str, attr] = m;
    const i = m.index!;
    // Quotes and attribute names only mean something inside a tag; elsewhere they are text.
    if ((str || attr) && !inTag) continue;
    push(src.slice(at, i), 'plain');
    if (comment) push(all, 'comment');
    else if (variable) push(all, 'var');
    else if (open) {
      inTag = true;
      push(all, 'tag');
    } else if (close) {
      inTag = false;
      push(all, 'tag');
    } else if (str) push(all, 'string');
    else push(all, 'attr');
    at = i + all.length;
  }
  push(src.slice(at), 'plain');
  return out;
}

// iOS swaps typed quotes and dashes for typographic ones ("--" becomes a dash), which breaks HTML, and
// React Native can't turn that off. Undo it in what was just typed: a short burst (typing can arrive
// a few characters at a time). A longer insertion is a paste, and its quotes and dashes are left alone.
const TYPED = 32;
export function unsmart(prev: string, next: string) {
  let a = 0;
  while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
  let b = 0;
  while (b < prev.length - a && b < next.length - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++;
  const added = next.slice(a, next.length - b);
  if (!added || added.length > TYPED || !/[\u2018\u2019\u201C\u201D\u2013\u2014]/.test(added)) return next;
  // A dash replaced "--" (or the "-" before it, already in the text).
  const before = prev.slice(a, prev.length - b) === '-' ? '' : null;
  const fixed = added
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '--');
  return next.slice(0, a) + (before ?? '') + fixed + next.slice(next.length - b);
}

const colorOf = (t: Palette, k: Span['kind']) =>
  k === 'tag'
    ? t.info
    : k === 'string'
      ? t.ok
      : k === 'var'
        ? t.warn
        : k === 'comment' || k === 'attr'
          ? t.muted
          : t.text;

function CodeInput({
  label,
  value,
  onChange,
  placeholder,
  error,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  placeholder: string;
  error?: string | null;
}) {
  const { t } = useTheme();
  const [width, setWidth] = useState(0);
  const lines = useMemo(() => value.split('\n'), [value]);
  const cols = useMemo(() => lines.reduce((n, l) => Math.max(n, l.length), 0), [lines]);
  const rich = value.length <= MAX_HIGHLIGHT && cols <= MAX_COLS;
  const spans = useMemo(() => (rich ? highlight(value) : null), [rich, value]);
  const gutter = rich ? String(lines.length).length * CH + PAD + 8 : 0;
  const inner = Math.max(width - gutter, cols * CH + PAD * 2 + CH);
  const font = { fontFamily: fonts.mono, fontSize: SIZE, lineHeight: LINE };
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);

  const input = (
    <TextInput
      ref={ref}
      accessibilityLabel={label}
      multiline
      scrollEnabled={false}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      smartInsertDelete={false}
      placeholder={placeholder}
      placeholderTextColor={t.muted}
      maxFontSizeMultiplier={1.6}
      onChangeText={(s) => onChange(unsmart(value, s))}
      value={spans ? undefined : value}
      style={[styles.code, font, { color: t.text }, rich ? { width: inner } : { flex: 1 }]}>
      {spans && (
        <RNText style={font}>
          {spans.map((s, n) => (
            <RNText
              key={n}
              style={{ color: colorOf(t, s.kind), fontStyle: s.kind === 'comment' ? 'italic' : 'normal' }}>
              {s.text}
            </RNText>
          ))}
        </RNText>
      )}
    </TextInput>
  );

  return (
    // A tap anywhere in the box (the gutter, below the last line) puts the cursor in the code.
    <Pressable
      accessible={false}
      onPress={() => ref.current?.focus()}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.editor, { backgroundColor: t.surface, borderColor: error ? t.warn : t.border }]}>
      {rich ? (
        <>
          {/* Outside the sideways scroll, so the numbers stay put while long lines scroll. */}
          <RNText
            accessible={false}
            importantForAccessibility="no"
            style={[styles.gutter, font, { width: gutter, color: t.muted, borderColor: t.divider }]}>
            {lines.map((_, n) => n + 1).join('\n')}
          </RNText>
          <ScrollView horizontal bounces={false} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator>
            {input}
          </ScrollView>
        </>
      ) : (
        input
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 20, flexWrap: 'wrap' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  preview: { height: 420, borderWidth: 1, borderRadius: radius.input, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  editor: { minHeight: 220, borderWidth: 1, borderRadius: radius.input, overflow: 'hidden', flexDirection: 'row' },
  gutter: { paddingTop: PAD, paddingRight: 8, textAlign: 'right', borderRightWidth: StyleSheet.hairlineWidth },
  code: { minHeight: 218, paddingTop: PAD, paddingBottom: PAD, paddingHorizontal: PAD, textAlignVertical: 'top' },
});
