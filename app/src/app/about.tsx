import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { Image, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Group, Row, TopBar } from '@/components/list';
import { Text } from '@/components/text';
import { FEEDBACK_URL, ISSUES_URL, WEB_URL } from '@/lib/config';
import { useTheme } from '@/theme/theme';
import { brand, fonts } from '@/theme/tokens';
import { track } from '@/lib/analytics';

// Reference: lt-About.
export default function About() {
  const { t, scheme } = useTheme();
  const { t: tr } = useTranslation();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? '—';
  const web = (path: string) => () => {
    track('link_opened', { target: `web${path}` });
    WebBrowser.openBrowserAsync(`${WEB_URL}${path}`);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.hero}>
          <Image
            source={require('../../assets/images/icon.png')}
            accessibilityIgnoresInvertColors
            style={[styles.icon, scheme === 'dark' && { borderWidth: 1, borderColor: t.border }]}
          />
          <Text style={styles.word} accessibilityRole="header">
            re
            <Text style={styles.word} color={scheme === 'dark' ? brand.lime : t.text}>
              :
            </Text>
          </Text>
          <Text variant="secondary" muted style={{ fontFamily: fonts.mono }}>
            {version}
          </Text>
          <Text variant="secondary" muted>
            {tr('about.madeBy')}{' '}
            <Text
              variant="secondary"
              onPress={() => {
                track('link_opened', { target: 'oprimo' });
                WebBrowser.openBrowserAsync('https://oprimo.dev');
              }}>
              oprimo.dev
            </Text>
          </Text>
        </View>

        <Group>
          <Row label={tr('about.whatsNew')} meta={version} mono onPress={() => router.push('/whats-new')} />
          <Row label={tr('about.terms')} onPress={web('/terms')} />
          <Row label={tr('about.privacy')} onPress={web('/privacy')} />
          <Row label={tr('about.support')} onPress={web('/support')} />
          <Row
            label={tr('about.reportProblem')}
            onPress={() => {
              track('link_opened', { target: 'issues' });
              WebBrowser.openBrowserAsync(ISSUES_URL);
            }}
          />
          <Row
            label={tr('about.feedback')}
            onPress={() => {
              track('link_opened', { target: 'feedback' });
              WebBrowser.openBrowserAsync(FEEDBACK_URL);
            }}
          />
          <Row label={tr('about.licenses')} onPress={() => router.push('/licenses')} last />
        </Group>

        <Group>
          <Row
            label={tr('about.follow')}
            meta="@oprimodev"
            onPress={() => {
              track('link_opened', { target: 'x' });
              Linking.openURL('https://x.com/oprimodev');
            }}
            last
          />
        </Group>

        <Pressable accessibilityRole="link" onPress={() => router.push('/access')} style={styles.link}>
          <Text variant="secondary" muted>
            {tr('about.access')}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 20 },
  hero: { alignItems: 'center', gap: 6, paddingVertical: 12 },
  icon: { width: 84, height: 84, borderRadius: 20, marginBottom: 8 },
  word: { fontFamily: fonts.bold, fontSize: 28, letterSpacing: -1.4 },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});
