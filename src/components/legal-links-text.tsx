import { router } from 'expo-router';
import { Trans } from 'react-i18next';

import { AppText, type TextVariant } from './ui/app-text';

/**
 * A translated sentence where <terms>…</terms> and <privacy>…</privacy>
 * become links to the legal screens.
 */
export function LegalLinksText({
  i18nKey,
  variant = 'small',
  center,
}: {
  i18nKey: string;
  variant?: TextVariant;
  center?: boolean;
}) {
  return (
    <AppText variant={variant} center={center}>
      <Trans
        i18nKey={i18nKey}
        components={{
          terms: <AppText variant="link" accessibilityRole="link" onPress={() => router.push('/legal/terms')} />,
          privacy: <AppText variant="link" accessibilityRole="link" onPress={() => router.push('/legal/privacy')} />,
        }}
      />
    </AppText>
  );
}
