import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isValidEmail } from '@/components/email-password-form';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { TopBar } from '@/components/ui/top-bar';
import { sendPasswordResetEmail, verifyPasswordResetCode } from '@/lib/auth-actions';
import { errorKey } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';

/** Step 1: send the reset email. Step 2: type the code (or tap the link) → choose a new password. */
export default function ForgotPassword() {
  const { t } = useTranslation();
  const { setPasswordRecovery } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(String(params.email ?? ''));
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!isValidEmail(email) || loading) return;
    setError(null);
    setLoading(true);
    try {
      await sendPasswordResetEmail(email);
      setSent(true);
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setLoading(false);
    }
  };

  const verify = async () => {
    if (code.trim().length < 6 || loading) return;
    setError(null);
    setLoading(true);
    // Mark the recovery before the session appears, so the app shows the new-password screen.
    setPasswordRecovery(true);
    try {
      await verifyPasswordResetCode(email, code);
      router.replace('/reset-password');
    } catch (e) {
      setPasswordRecovery(false);
      setError(t(errorKey(e)));
      setLoading(false);
    }
  };

  return (
    <Screen
      topBar={<TopBar />}
      footer={
        sent ? (
          <>
            <Button
              testID="forgot-verify"
              title={t('forgot.verify')}
              disabled={code.trim().length < 6}
              loading={loading}
              onPress={() => void verify()}
            />
            <Button title={t('forgot.backToSignIn')} variant="ghost" onPress={() => router.back()} />
          </>
        ) : (
          <Button
            testID="forgot-send"
            title={t('forgot.send')}
            disabled={!isValidEmail(email)}
            loading={loading}
            onPress={() => void send()}
          />
        )
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('forgot.title')}
      </AppText>
      <AppText variant="muted">{sent ? t('forgot.sentBody', { email: email.trim() }) : t('forgot.body')}</AppText>
      {error ? <Banner message={error} /> : null}
      {sent ? (
        <TextField
          testID="forgot-code"
          label={t('forgot.codeLabel')}
          value={code}
          onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 10))}
          keyboardType="number-pad"
          inputMode="numeric"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={10}
          style={{ letterSpacing: 6, fontSize: 24, fontWeight: '700' }}
        />
      ) : (
        <TextField
          testID="forgot-email"
          label={t('auth.email')}
          placeholder={t('auth.emailPlaceholder')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          onSubmitEditing={() => void send()}
        />
      )}
    </Screen>
  );
}
