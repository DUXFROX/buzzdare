import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard } from 'react-native';

import { EmailPasswordFields, useEmailPassword } from '@/components/email-password-form';
import { SocialSignIn } from '@/components/social-sign-in';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { signUpWithEmail } from '@/lib/auth-actions';
import { errorKey } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';

export default function SignUp() {
  const { t } = useTranslation();
  const { setSignupDraft } = useAuth();
  const form = useEmailPassword();
  const [loading, setLoading] = useState(false);
  const [socialBusy, setSocialBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    form.setTouched(true);
    if (!form.valid || loading) return;
    // Close the keyboard so the result (error banner at the top) is visible.
    Keyboard.dismiss();
    setError(null);
    setLoading(true);
    try {
      const signedIn = await signUpWithEmail(form.email, form.password);
      // Signed in right away (email confirmation off): the app moves on by itself.
      if (!signedIn) router.push({ pathname: '/verify-email', params: { email: form.email.trim() } });
    } catch (e) {
      setError(t(errorKey(e)));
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
            testID="sign-up-submit"
            title={t('auth.signUpButton')}
            loading={loading}
            disabled={socialBusy}
            onPress={() => void submit()}
          />
          <Button
            title={t('auth.haveAccount')}
            variant="ghost"
            onPress={() => {
              setSignupDraft(null);
              router.replace('/sign-in');
            }}
          />
        </>
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('auth.signUpTitle')}
      </AppText>
      <AppText variant="muted">{t('auth.signUpSubtitle')}</AppText>
      {error ? <Banner message={error} testID="sign-up-error" /> : null}
      <SocialSignIn disabled={loading} onBusyChange={setSocialBusy} onError={(e) => setError(t(errorKey(e)))} />
      <EmailPasswordFields form={form} mode="signUp" onSubmit={() => void submit()} />
    </Screen>
  );
}
