import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Logo } from '@/components/logo';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { isSupabaseConfigured } from '@/lib/config';
import { useAuth } from '@/providers/auth-provider';

/**
 * Entry point and fallback of the app: it shows nothing itself and sends
 * the user to the screen that matches their situation.
 */
export default function Index() {
  const { t } = useTranslation();
  const auth = useAuth();

  if (!isSupabaseConfigured) {
    return (
      <Screen centered>
        <View style={{ alignItems: 'center', gap: 24 }}>
          <Logo />
          <AppText variant="title" center>
            {t('setup.title')}
          </AppText>
          <AppText variant="muted" center>
            {t('setup.body')}
          </AppText>
        </View>
      </Screen>
    );
  }

  if (!auth.initialized) return <LoadingView />;
  if (auth.ageBlocked) return <Redirect href="/blocked" />;
  if (!auth.disclaimerAccepted) return <Redirect href="/welcome" />;
  if (!auth.session) return <Redirect href="/start" />;
  if (auth.passwordRecovery) return <Redirect href="/reset-password" />;

  switch (auth.profileState.status) {
    case 'ready':
      return <Redirect href="/home" />;
    case 'missing':
      return <Redirect href="/profile-setup" />;
    case 'error':
      return (
        <Screen
          centered
          footer={
            <>
              <Button title={t('common.retry')} onPress={() => void auth.refreshProfile()} />
              <Button title={t('settings.signOut')} variant="ghost" onPress={() => void auth.signOut()} />
            </>
          }
        >
          <AppText variant="title" center>
            {t('errors.profileLoad')}
          </AppText>
          <AppText variant="muted" center>
            {t('errors.network')}
          </AppText>
        </Screen>
      );
    default:
      return <LoadingView label={t('common.loading')} />;
  }
}
