import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { completeAuthFromUrl } from '@/lib/auth-actions';

/**
 * Landing screen for links that come back into the app:
 * buzzdare://auth-callback?code=...  (Google sign-in, email confirmation link).
 */
export default function AuthCallback() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const query = [
      ['code', params.code],
      ['error', params.error],
      ['error_description', params.error_description],
    ]
      .filter(([, value]) => value)
      .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
      .join('&');

    completeAuthFromUrl(`buzzdare://auth-callback?${query}`)
      .then(() => {
        if (active) router.replace('/');
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [params.code, params.error, params.error_description]);

  if (!failed) return <LoadingView label={t('callback.working')} />;

  return (
    <Screen centered footer={<Button title={t('callback.home')} onPress={() => router.replace('/')} />}>
      <AppText variant="title" center>
        {t('callback.failed')}
      </AppText>
    </Screen>
  );
}
