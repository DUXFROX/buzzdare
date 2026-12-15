import '@/i18n';

import { BricolageGrotesque_400Regular } from '@expo-google-fonts/bricolage-grotesque/400Regular';
import { BricolageGrotesque_500Medium } from '@expo-google-fonts/bricolage-grotesque/500Medium';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque/600SemiBold';
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { DarkTheme, type Href, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { NotificationOpener } from '@/components/notification-opener';
import { AuthProvider, type ProfileState, useAuth } from '@/providers/auth-provider';
import { colors } from '@/theme/tokens';

// Keep the native splash screen until fonts, saved settings and the session are ready.
void SplashScreen.preventAutoHideAsync();

// When a screen becomes forbidden (e.g. after signing out), the app falls back to
// "index", which sends the user to the right place.
export const unstable_settings = { anchor: 'index' };

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    card: colors.background,
    text: colors.text,
    border: colors.border,
    primary: colors.primary,
  },
};

export default function RootLayout() {
  // Only the five weights the app uses (each file is ~90 KB).
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_400Regular,
    BricolageGrotesque_500Medium,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
  });

  return (
    <KeyboardProvider>
      <ThemeProvider value={navigationTheme}>
        <AuthProvider>
          <SplashController fontsReady={fontsLoaded || Boolean(fontError)} />
          <RootNavigator />
          <StatusBar style="light" />
        </AuthProvider>
      </ThemeProvider>
    </KeyboardProvider>
  );
}

function SplashController({ fontsReady }: { fontsReady: boolean }) {
  const { initialized } = useAuth();
  useEffect(() => {
    if (fontsReady && initialized) void SplashScreen.hideAsync();
  }, [fontsReady, initialized]);
  return null;
}

/**
 * Which screens exist right now depends on who is using the phone.
 * Exactly one of these groups is open at a time:
 *   blocked → welcome (safety rules) → (auth) → (onboarding) → (app)
 */
function RootNavigator() {
  const { initialized, session, profileState, disclaimerAccepted, ageBlocked, passwordRecovery } = useAuth();
  // Nothing is shown (the splash screen stays) until the saved state is known.
  if (!initialized) return null;
  return (
    <>
      <Navigator
        session={Boolean(session)}
        profileStatus={profileState.status}
        disclaimerAccepted={disclaimerAccepted}
        ageBlocked={ageBlocked}
        passwordRecovery={passwordRecovery}
      />
      {Platform.OS !== 'web' && session && profileState.status === 'ready' ? <NotificationOpener /> : null}
    </>
  );
}

type NavigatorProps = {
  session: boolean;
  profileStatus: ProfileState['status'];
  disclaimerAccepted: boolean;
  ageBlocked: boolean;
  passwordRecovery: boolean;
};

function Navigator({ session, profileStatus, disclaimerAccepted, ageBlocked, passwordRecovery }: NavigatorProps) {
  const pathname = usePathname();

  const blocked = ageBlocked;
  const needsDisclaimer = !blocked && !disclaimerAccepted;
  const signedOut = !blocked && disclaimerAccepted && !session;
  const signedIn = !blocked && disclaimerAccepted && session && !passwordRecovery;
  const needsProfile = signedIn && profileStatus === 'missing';
  const ready = signedIn && profileStatus === 'ready';

  // Where the user should be for their current situation ("/" = waiting or error screen).
  let target: Href = '/';
  if (blocked) target = '/blocked';
  else if (needsDisclaimer) target = '/welcome';
  else if (signedOut) target = '/start';
  else if (session && passwordRecovery) target = '/reset-password';
  else if (needsProfile) target = '/profile-setup';
  else if (ready) target = '/home';

  // When the situation changes (rules accepted, signed in/out, profile created...),
  // move to the matching screen. The guards below make sure no other screen is reachable.
  const lastTarget = useRef(target);
  useEffect(() => {
    if (lastTarget.current === target) return;
    lastTarget.current = target;
    if (pathname !== target) router.replace(target);
  }, [target, pathname]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" options={{ animation: 'fade' }} />

      <Stack.Protected guard={blocked}>
        <Stack.Screen name="blocked" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={needsDisclaimer}>
        <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={signedOut}>
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={needsProfile}>
        <Stack.Screen name="(onboarding)" options={{ animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={ready}>
        <Stack.Screen name="(app)" options={{ animation: 'fade' }} />
      </Stack.Protected>

      {/* Always reachable */}
      <Stack.Screen name="auth-callback" options={{ animation: 'fade' }} />
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="safety" options={{ presentation: 'modal' }} />
      <Stack.Screen name="legal/privacy" options={{ presentation: 'modal' }} />
      <Stack.Screen name="legal/terms" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
