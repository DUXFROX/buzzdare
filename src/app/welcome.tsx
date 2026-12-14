import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { LegalLinksText } from '@/components/legal-links-text';
import { Logo } from '@/components/logo';
import { SafetyRules } from '@/components/safety-rules';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/providers/auth-provider';

/** First launch: the safety rules everyone accepts before playing (spec 10). */
export default function Welcome() {
  const { t } = useTranslation();
  const { acceptDisclaimer } = useAuth();
  const [saving, setSaving] = useState(false);

  return (
    <Screen
      footer={
        <>
          <Button
            testID="welcome-agree"
            title={t('welcome.agree')}
            loading={saving}
            onPress={async () => {
              setSaving(true);
              await acceptDisclaimer();
            }}
          />
          <LegalLinksText i18nKey="start.legal" variant="caption" center />
        </>
      }
    >
      <View style={{ alignItems: 'center', marginTop: 8 }}>
        <Logo size="small" />
      </View>
      <AppText variant="title" accessibilityRole="header">
        {t('welcome.title')}
      </AppText>
      <AppText variant="muted">{t('welcome.intro')}</AppText>
      <SafetyRules />
    </Screen>
  );
}
