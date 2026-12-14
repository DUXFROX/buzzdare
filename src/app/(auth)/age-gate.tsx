import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AgeCheckForm, useAgeCheck } from '@/components/age-check-form';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { useAuth } from '@/providers/auth-provider';

/**
 * Age gate before creating an account (spec 3): date of birth + 18+ confirmation.
 * Under 18 → this phone is blocked and no account is created.
 * The server checks the date again when the profile is created.
 */
export default function AgeGate() {
  const { t } = useTranslation();
  const { blockForAge, setSignupDraft } = useAuth();
  const ageCheck = useAgeCheck();
  const [busy, setBusy] = useState(false);

  const onContinue = async () => {
    const outcome = ageCheck.evaluate();
    if (outcome.kind === 'invalid') return;
    if (outcome.kind === 'underage') {
      setBusy(true);
      await blockForAge();
      return;
    }
    setSignupDraft({ birthDate: outcome.isoDate, adultConfirmed: true });
    router.push('/sign-up');
  };

  return (
    <Screen
      topBar={<TopBar />}
      footer={
        <Button
          testID="age-continue"
          title={t('common.continue')}
          disabled={!ageCheck.canContinue}
          loading={busy}
          onPress={() => void onContinue()}
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('ageGate.title')}
      </AppText>
      <AppText variant="muted">{t('ageGate.subtitle')}</AppText>
      <AgeCheckForm check={ageCheck} />
    </Screen>
  );
}
