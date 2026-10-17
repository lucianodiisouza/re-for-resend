import { router } from 'expo-router';
import { ArrowRight, Bell, CircleQuestionMark, Globe, Inbox, Lock, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { useAuth, type SignInError } from '@/auth/auth';
import { languages, setLanguage, useLang } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

// Reference: design/lt-Login.
export default function Login() {
  const { t } = useTheme();
  const { t: tr } = useTranslation();
  const { signIn, expired } = useAuth();
  const insets = useSafeAreaInsets();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Exclude<SignInError, 'cancelled'> | null>(null);

  const onSignIn = async () => {
    setBusy(true);
    setError(null);
    const err = await signIn();
    setBusy(false);
    if (err && err !== 'cancelled') setError(err);
  };

  const notice = error ? tr(`login.error.${error}`) : expired ? tr('login.expired') : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }}>
      <View style={[styles.langs, { backgroundColor: t.surface, borderColor: t.border, top: insets.top + 8 }]}>
        {languages.map((l) => {
          const on = l.code === lang;
          return (
            <Pressable
              key={l.code}
              accessibilityRole="button"
              accessibilityLabel={l.label}
              accessibilityState={{ selected: on }}
              onPress={() => setLanguage(l.code)}
              style={[styles.lang, on && { backgroundColor: t.selBg }]}>
              <Text style={{ fontFamily: fonts.monoMedium, fontSize: 12, letterSpacing: 0.5 }} color={on ? t.selFg : t.muted}>
                {l.short}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.body}>
        <View style={{ gap: 14 }}>
          <Text style={styles.wordmark} accessibilityRole="header" accessibilityLabel="re:">
            re<Text style={styles.wordmark} color={t.hi}>:</Text>
          </Text>
          <Text style={styles.tagline}>{tr('login.tagline')}</Text>
        </View>
        <View style={{ gap: 14 }}>
          <Bullet icon={Bell} title={tr('login.b1')} sub={tr('login.b1sub')} />
          <Bullet icon={Inbox} title={tr('login.b2')} sub={tr('login.b2sub')} />
          <Bullet icon={Globe} title={tr('login.b3')} sub={tr('login.b3sub')} />
        </View>
      </View>

      <View style={styles.footer}>
        {notice && (
          <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: t.warnBg }]}>
            <Text variant="secondary" color={t.warn}>
              {notice}
            </Text>
          </View>
        )}
        {error === 'denied' && (
          <Pressable accessibilityRole="link" onPress={() => router.push('/access')} style={styles.accessLink}>
            <CircleQuestionMark size={16} color={t.text} strokeWidth={2} />
            <Text variant="bodyMedium">{tr('about.access')}</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={onSignIn}
          style={({ pressed }) => [styles.cta, { backgroundColor: t.priBg }, (pressed || busy) && { opacity: 0.85 }]}>
          {busy ? (
            <ActivityIndicator color={t.priFg} />
          ) : (
            <>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }} color={t.priFg}>
                {tr('login.cta')}
              </Text>
              <ArrowRight size={18} color={t.priFg} strokeWidth={2} />
            </>
          )}
        </Pressable>
        <View style={styles.note}>
          <Lock size={14} color={t.muted} strokeWidth={2} style={{ marginTop: 2 }} />
          <Text variant="secondary" muted style={{ textAlign: 'center', lineHeight: 19, flexShrink: 1 }}>
            {tr('login.note')}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Bullet({ icon: Icon, title, sub }: { icon: LucideIcon; title: string; sub: string }) {
  const { t } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={[styles.bulletIcon, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Icon size={18} color={t.text} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyMedium">{title}</Text>
        <Text variant="secondary" muted>
          {sub}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  langs: { position: 'absolute', right: 20, zIndex: 1, flexDirection: 'row', gap: 2, padding: 2, borderRadius: radius.chip, borderWidth: 1 },
  lang: { minWidth: 44, minHeight: 40, paddingHorizontal: 10, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingHorizontal: 24, justifyContent: 'center', gap: 36 },
  wordmark: { fontFamily: fonts.bold, fontSize: 88, letterSpacing: -3.5, lineHeight: 92 },
  tagline: { fontFamily: fonts.medium, fontSize: 22, letterSpacing: -0.2, lineHeight: 29, maxWidth: 300 },
  bulletIcon: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: 24, paddingBottom: 18, gap: 14 },
  notice: { borderRadius: 12, padding: 12 },
  accessLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center' },
  cta: { minHeight: 52, borderRadius: radius.button, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  note: { flexDirection: 'row', gap: 6, justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 8 },
});
