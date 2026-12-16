import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { TopBar } from '@/components/ui/top-bar';
import { confirmEmailWithCode, resendConfirmationEmail } from '@/lib/auth-actions';
import { errorKey } from '@/lib/errors';
import { fonts } from '@/theme/tokens';

const RESEND_SECONDS = 60;

/** After sign-up when email confirmation is on: type the code, or tap the link in the email. */
export default function VerifyEmail() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string; resend?: string }>();
  const email = String(params.email ?? '');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(params.resend ? 0 : RESEND_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const confirm = async () => {
    if (code.trim().length < 6 || loading) return;
    setError(null);
    Keyboard.dismiss();
    setLoading(true);
    try {
      await confirmEmailWithCode(email, code);
      // Signed in: the app moves on to profile creation by itself.
    } catch (e) {
      setError(t(errorKey(e)));
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(null);
    setInfo(null);
    try {
      await resendConfirmationEmail(email);
      setInfo(t('verify.resent'));
      setCooldown(RESEND_SECONDS);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  };

  return (
    <Screen
      topBar={<TopBar />}
      footer={
        <>
          <Button
            testID="verify-submit"
            title={t('verify.confirm')}
            disabled={code.trim().length < 6}
            loading={loading}
            onPress={() => void confirm()}
          />
          <Button
            title={cooldown > 0 ? t('verify.resendIn', { seconds: cooldown }) : t('verify.resend')}
            variant="secondary"
            disabled={cooldown > 0}
            onPress={() => void resend()}
          />
        </>
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('verify.title')}
      </AppText>
      <AppText variant="muted">{t('verify.body', { email })}</AppText>
      {error ? <Banner message={error} /> : null}
      {info ? <Banner tone="success" message={info} /> : null}
      <TextField
        testID="verify-code"
        label={t('verify.codeLabel')}
        value={code}
        onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 10))}
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={10}
        style={{ letterSpacing: 6, fontSize: 24, fontFamily: fonts.bold }}
        onSubmitEditing={() => void confirm()}
      />
      <AppText
        variant="link"
        accessibilityRole="link"
        onPress={() => router.replace({ pathname: '/sign-in', params: { email } })}
      >
        {t('verify.alreadyConfirmed')}
      </AppText>
    </Screen>
  );
}
