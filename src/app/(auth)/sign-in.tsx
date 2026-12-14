import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, View } from 'react-native';

import { EmailPasswordFields, useEmailPassword } from '@/components/email-password-form';
import { SocialSignIn } from '@/components/social-sign-in';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { signInWithEmail } from '@/lib/auth-actions';
import { errorKey } from '@/lib/errors';

export default function SignIn() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string }>();
  const form = useEmailPassword(params.email ? String(params.email) : '');
  const [loading, setLoading] = useState(false);
  const [socialBusy, setSocialBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  const submit = async () => {
    form.setTouched(true);
    if (!form.emailOk || form.password.length === 0 || loading) return;
    // Close the keyboard so the result (error banner at the top) is visible.
    Keyboard.dismiss();
    setError(null);
    setNeedsConfirmation(false);
    setLoading(true);
    try {
      await signInWithEmail(form.email, form.password);
      // Success: the session changes and the app moves on by itself.
    } catch (e) {
      const key = errorKey(e);
      setNeedsConfirmation(key === 'errors.emailNotConfirmed');
      setError(t(key));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      topBar={<TopBar />}
      footer={
        <>
          <Button
            testID="sign-in-submit"
            title={t('auth.signInButton')}
            loading={loading}
            disabled={socialBusy}
            onPress={() => void submit()}
          />
          <Button title={t('auth.noAccount')} variant="ghost" onPress={() => router.replace('/age-gate')} />
        </>
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('auth.signInTitle')}
      </AppText>
      <AppText variant="muted">{t('auth.signInSubtitle')}</AppText>
      {error ? <Banner message={error} testID="sign-in-error" /> : null}
      {needsConfirmation ? (
        <Button
          title={t('verify.resend')}
          variant="secondary"
          size="compact"
          onPress={() => router.push({ pathname: '/verify-email', params: { email: form.email.trim(), resend: '1' } })}
        />
      ) : null}
      <SocialSignIn disabled={loading} onBusyChange={setSocialBusy} onError={(e) => setError(t(errorKey(e)))} />
      <EmailPasswordFields form={form} mode="signIn" onSubmit={() => void submit()} />
      <View style={{ alignItems: 'flex-end' }}>
        <AppText
          variant="link"
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/forgot-password', params: { email: form.email.trim() } })}
        >
          {t('auth.forgotPassword')}
        </AppText>
      </View>
    </Screen>
  );
}
