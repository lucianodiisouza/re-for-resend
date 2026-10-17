import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Text } from '@/components/text';
import { useAuth } from '@/auth/auth';
import { Button, Card, Screen, Segmented } from '@/components/ui';
import { languages, setLanguage, useLang } from '@/i18n';
import { useTheme, type ThemePref } from '@/theme/theme';

export default function More() {
  const { t: tr } = useTranslation();
  const { pref, setPref } = useTheme();
  const lang = useLang();
  const { signOut } = useAuth();

  return (
    <Screen>
      <Text variant="screenTitle" accessibilityRole="header">
        {tr('more.title')}
      </Text>

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('more.appearance')}</Text>
        <Card style={{ padding: 14 }}>
          <Segmented<ThemePref>
            stretch
            value={pref}
            onChange={setPref}
            options={(['dark', 'light', 'system'] as const).map((v) => ({ value: v, label: tr(`more.theme.${v}`) }))}
          />
        </Card>
      </View>

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('more.language')}</Text>
        <Card style={{ padding: 14 }}>
          <Segmented
            stretch
            value={lang}
            onChange={setLanguage}
            options={languages.map((l) => ({ value: l.code, label: l.label }))}
          />
        </Card>
      </View>

      <View style={{ gap: 10 }}>
        <Text variant="section">{tr('more.account')}</Text>
        <View style={{ flexDirection: 'row' }}>
          <Button label={tr('more.signOut')} kind="secondary" onPress={signOut} />
        </View>
      </View>
    </Screen>
  );
}
