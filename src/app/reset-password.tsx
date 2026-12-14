import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner, LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { completeAuthFromUrl, setNewPassword } from '@/lib/auth-actions';
import { errorKey } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';

const MIN_PASSWORD = 8;

/**
 * Choose a new password. Reached either from the code in the reset email
 * (forgot-password screen) or from the link: buzzdare://reset-password?code=...
 */
export default function ResetPassword() {
  const { t } = useTranslation();
  const { session, passwordRecovery, setPasswordRecovery, signOut } = useAuth();
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [linkState, setLinkState] = useState<'checking' | 'done' | 'failed'>(params.code ? 'checking' : 'done');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Opened from the email link: exchange the one-time code first. Supabase then
  // reports a "password recovery" session (only for codes made by a reset request
  // on this phone); anything else is treated as an invalid link.
  useEffect(() => {
    if (!params.code) return;
    let active = true;
    completeAuthFromUrl(`buzzdare://reset-password?code=${encodeURIComponent(String(params.code))}`).then(
      () => {
        if (active) setLinkState('done');
      },
      () => {
        if (!active) return;
        setPasswordRecovery(false);
        setLinkState('failed');
      },
    );
    return () => {
      active = false;
    };
  }, [params.code, setPasswordRecovery]);

  if (linkState === 'checking') return <LoadingView label={t('reset.checking')} />;

  if (linkState === 'failed' || params.error_description || !session || !passwordRecovery) {
    return (
      <Screen centered footer={<Button title={t('callback.home')} onPress={() => router.replace('/')} />}>
        <AppText variant="title" center>
          {t('reset.invalidLink')}
        </AppText>
      </Screen>
    );
  }

  const tooShort = password.length > 0 && password.length < MIN_PASSWORD;
  const mismatch = confirm.length > 0 && confirm !== password;
  const canSave = password.length >= MIN_PASSWORD && confirm === password;

  const save = async () => {
    setError(null);
    Keyboard.dismiss();
    setSaving(true);
    try {
      await setNewPassword(password);
      setPasswordRecovery(false);
      router.replace('/');
    } catch (e) {
      setError(t(errorKey(e)));
      setSaving(false);
    }
  };

  return (
    <Screen
      footer={
        <>
          <Button testID="reset-save" title={t('reset.save')} disabled={!canSave} loading={saving} onPress={() => void save()} />
          <Button
            title={t('reset.cancel')}
            variant="ghost"
            disabled={saving}
            onPress={async () => {
              await signOut();
              router.replace('/');
            }}
          />
        </>
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('reset.title')}
      </AppText>
      <AppText variant="muted">{t('reset.body')}</AppText>
      {error ? <Banner message={error} /> : null}
      <TextField
        label={t('reset.newPassword')}
        value={password}
        onChangeText={setPassword}
        password
        autoComplete="new-password"
        textContentType="newPassword"
        autoCapitalize="none"
        error={tooShort ? t('auth.passwordTooShort') : null}
        hint={t('auth.passwordHint')}
      />
      <TextField
        label={t('reset.confirmPassword')}
        value={confirm}
        onChangeText={setConfirm}
        password
        autoComplete="new-password"
        textContentType="newPassword"
        autoCapitalize="none"
        error={mismatch ? t('reset.mismatch') : null}
      />
    </Screen>
  );
}
