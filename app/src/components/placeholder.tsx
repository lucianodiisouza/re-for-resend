import { useTranslation } from 'react-i18next';

import { Text } from '@/components/text';
import { Screen } from '@/components/ui';

// Temporary body for tabs that are not built yet.
export function Placeholder({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <Screen>
      <Text variant="screenTitle" accessibilityRole="header">
        {t(titleKey)}
      </Text>
      <Text muted>{t('soon')}</Text>
    </Screen>
  );
}
