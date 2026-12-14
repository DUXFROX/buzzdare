import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { isAppleSignInAvailable, signInWithApple, signInWithGoogle } from '@/lib/auth-actions';
import { config } from '@/lib/config';
import { isUserCancellation } from '@/lib/errors';
import { colors, radius, spacing, touch } from '@/theme/tokens';

import { AppText } from './ui/app-text';
import { Button } from './ui/button';

type SocialSignInProps = {
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onError: (error: unknown) => void;
};

/**
 * "Continue with Apple" (iPhone) and "Continue with Google".
 * Each button only appears once it is switched on in .env (see README).
 * On success the session changes and the app moves on by itself.
 */
export function SocialSignIn({ disabled, onBusyChange, onError }: SocialSignInProps) {
  const { t } = useTranslation();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState<'apple' | 'google' | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !config.appleSignInEnabled) return;
    let active = true;
    isAppleSignInAvailable().then((available) => {
      if (active) setAppleAvailable(available);
    });
    return () => {
      active = false;
    };
  }, []);

  const run = async (provider: 'apple' | 'google') => {
    setBusy(provider);
    onBusyChange?.(true);
    try {
      if (provider === 'apple') await signInWithApple();
      else await signInWithGoogle();
    } catch (error) {
      if (!isUserCancellation(error)) onError(error);
    } finally {
      setBusy(null);
      onBusyChange?.(false);
    }
  };

  const showGoogle = config.googleSignInEnabled;
  if (!appleAvailable && !showGoogle) return null;

  return (
    <View style={styles.wrapper}>
      {appleAvailable ? (
        <View pointerEvents={disabled || busy ? 'none' : 'auto'} style={(disabled || busy) && styles.dimmed}>
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={radius.md}
            style={styles.apple}
            onPress={() => void run('apple')}
          />
        </View>
      ) : null}
      {showGoogle ? (
        <Button
          testID="google-sign-in"
          title={t('auth.continueWithGoogle')}
          variant="secondary"
          loading={busy === 'google'}
          disabled={disabled || busy !== null}
          onPress={() => void run('google')}
        />
      ) : null}
      <View style={styles.divider}>
        <View style={styles.line} />
        <AppText variant="caption">{t('auth.orEmail')}</AppText>
        <View style={styles.line} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.md },
  apple: { width: '100%', height: touch.buttonHeight },
  dimmed: { opacity: 0.5 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
});
