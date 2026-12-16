import type { Session } from '@supabase/supabase-js';
import { createContext, type ReactNode, use, useCallback, useEffect, useRef, useState } from 'react';

import i18n, { resolveLanguage } from '@/i18n';
import { deleteMyAccountOnServer } from '@/lib/auth-actions';
import { forgetAvatarUrl } from '@/lib/avatar';
import {
  type LanguagePreference,
  readLocalFlags,
  saveAgeBlocked,
  saveDisclaimerAccepted,
  saveLanguagePreference,
} from '@/lib/local-flags';
import { disablePushNotifications } from '@/lib/push';
import { stopPurchases } from '@/lib/subscriptions';
import { supabase } from '@/lib/supabase';
import type { Gender } from '@/types/database';

/**
 * Everything the app needs to know about "who is using the phone":
 *  - local flags (safety rules accepted, age block, language),
 *  - the Supabase session,
 *  - the player's profile (or the fact that onboarding is not done yet).
 * The root layout uses this to decide which screens are reachable.
 */

export type MyProfile = {
  id: string;
  pseudo: string;
  avatarPath: string | null;
  gender: Gender;
  locale: string;
};

export type ProfileState =
  | { status: 'none' } // signed out
  | { status: 'loading' }
  | { status: 'missing' } // signed in, onboarding not finished
  | { status: 'ready'; profile: MyProfile }
  | { status: 'error' };

type ProfileResult = { userId: string; profile: MyProfile | null; failed: boolean };

/** Collected by the age gate before the account exists. Kept in memory only, never stored. */
export type SignupDraft = { birthDate: string; adultConfirmed: true };

type AuthContextValue = {
  initialized: boolean;
  session: Session | null;
  profileState: ProfileState;
  profile: MyProfile | null;
  disclaimerAccepted: boolean;
  ageBlocked: boolean;
  passwordRecovery: boolean;
  language: LanguagePreference;
  signupDraft: SignupDraft | null;
  setSignupDraft: (draft: SignupDraft | null) => void;
  acceptDisclaimer: () => Promise<void>;
  /** Blocks this phone; with a birth date and a session, the server also checks it and deletes the account. */
  blockForAge: (birthDate?: string) => Promise<void>;
  unblockForDevelopment: () => Promise<void>;
  setPasswordRecovery: (value: boolean) => void;
  setLanguage: (language: LanguagePreference) => Promise<void>;
  /** Reloads the profile. Returns false if it failed (the last known profile is kept). */
  refreshProfile: () => Promise<boolean>;
  /** Applies a change the server already accepted, without reloading. */
  updateLocalProfile: (patch: Partial<Omit<MyProfile, 'id'>>) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Rejects if the promise takes longer than `ms` (keeps the splash screen from hanging offline). */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function fetchMyProfile(userId: string): Promise<MyProfile | null> {
  const [publicPart, privatePart] = await Promise.all([
    supabase.from('profiles').select('id, pseudo, avatar_path').eq('id', userId).maybeSingle(),
    supabase.from('profile_private').select('gender, locale').eq('user_id', userId).maybeSingle(),
  ]);
  if (publicPart.error) throw publicPart.error;
  if (privatePart.error) throw privatePart.error;
  if (!publicPart.data || !privatePart.data) return null;
  return {
    id: publicPart.data.id,
    pseudo: publicPart.data.pseudo,
    avatarPath: publicPart.data.avatar_path,
    gender: privatePart.data.gender,
    locale: privatePart.data.locale,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initialized, setInitialized] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profileResult, setProfileResult] = useState<ProfileResult | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [ageBlocked, setAgeBlocked] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [language, setLanguageState] = useState<LanguagePreference>('system');
  const [signupDraft, setSignupDraft] = useState<SignupDraft | null>(null);
  const loadId = useRef(0);
  const loadedFor = useRef<string | null>(null);
  const authEventSeen = useRef(false);

  const userId = session?.user.id ?? null;

  // 1. Restore local flags, the saved session and (if signed in) the profile,
  //    before the first screen is shown: deep links then land on the right screen.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [flags, sessionResult] = await Promise.all([readLocalFlags(), supabase.auth.getSession()]);
      const initialSession = sessionResult.data.session;
      let initialProfile: ProfileResult | null = null;
      if (initialSession) {
        const id = initialSession.user.id;
        loadedFor.current = id;
        try {
          initialProfile = { userId: id, profile: await withTimeout(fetchMyProfile(id), 8000), failed: false };
        } catch {
          initialProfile = { userId: id, profile: null, failed: true };
        }
      }
      if (cancelled) return;
      setDisclaimerAccepted(flags.disclaimerAccepted);
      setAgeBlocked(flags.ageBlocked);
      setLanguageState(flags.language);
      await i18n.changeLanguage(resolveLanguage(flags.language));
      // A sign-out or sign-in may have happened while we were loading: keep the newer state.
      if (!authEventSeen.current) setSession(initialSession);
      setProfileResult(initialProfile);
      setInitialized(true);
    })();

    // 2. Follow sign-in / sign-out / token refresh. Keep this callback synchronous:
    //    calling Supabase from inside it can deadlock, so loading happens in an effect.
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event !== 'INITIAL_SESSION') authEventSeen.current = true;
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') setPasswordRecovery(false);
      setSession(nextSession);
    });

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  // 3. Load the profile whenever the signed-in user changes. Only the latest request counts.
  useEffect(() => {
    if (!initialized) return;
    if (!userId) {
      loadedFor.current = null;
      return;
    }
    if (loadedFor.current === userId) return; // already loaded at startup
    loadedFor.current = userId;
    const requestId = ++loadId.current;
    withTimeout(fetchMyProfile(userId), 10000).then(
      (profile) => {
        if (requestId === loadId.current) setProfileResult({ userId, profile, failed: false });
      },
      () => {
        if (requestId === loadId.current) setProfileResult({ userId, profile: null, failed: true });
      },
    );
  }, [initialized, userId]);

  // 4. The server writes dares and notifications in the profile's language: keep it in step
  //    with the app (language changed in Settings, phone set to another language, or a
  //    language the app only speaks since an update).
  const profileId = profileResult?.profile?.id ?? null;
  const profileLocale = profileResult?.profile?.locale ?? null;
  useEffect(() => {
    if (!initialized || !profileId || profileId !== userId || !profileLocale) return;
    const resolved = resolveLanguage(language);
    if (profileLocale === resolved) return;
    let cancelled = false;
    supabase.rpc('update_my_profile', { p_locale: resolved }).then(({ error }) => {
      if (cancelled || error) return;
      setProfileResult((previous) =>
        previous?.profile && previous.profile.id === profileId
          ? { ...previous, profile: { ...previous.profile, locale: resolved } }
          : previous,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [initialized, profileId, profileLocale, userId, language]);

  const refreshProfile = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;
    const requestId = ++loadId.current;
    setRefreshing(true);
    try {
      const profile = await withTimeout(fetchMyProfile(userId), 10000);
      if (requestId === loadId.current) setProfileResult({ userId, profile, failed: false });
      return true;
    } catch {
      // Keep what we already know about this user rather than leaving the app.
      if (requestId === loadId.current) {
        setProfileResult((previous) =>
          previous && previous.userId === userId && !previous.failed
            ? previous
            : { userId, profile: null, failed: true },
        );
      }
      return false;
    } finally {
      setRefreshing(false);
    }
  }, [userId]);

  const updateLocalProfile = useCallback((patch: Partial<Omit<MyProfile, 'id'>>) => {
    setProfileResult((previous) =>
      previous?.profile ? { ...previous, profile: { ...previous.profile, ...patch } } : previous,
    );
  }, []);

  // Derived, never stored: avoids showing someone else's profile for a moment.
  let profileState: ProfileState;
  if (!userId) profileState = { status: 'none' };
  else if (!profileResult || profileResult.userId !== userId) profileState = { status: 'loading' };
  else if (profileResult.failed) profileState = refreshing ? { status: 'loading' } : { status: 'error' };
  else if (profileResult.profile) profileState = { status: 'ready', profile: profileResult.profile };
  else profileState = { status: 'missing' };

  const acceptDisclaimer = useCallback(async () => {
    await saveDisclaimerAccepted();
    setDisclaimerAccepted(true);
  }, []);

  const signOut = useCallback(async () => {
    setSignupDraft(null);
    setPasswordRecovery(false);
    forgetAvatarUrl();
    await disablePushNotifications(); // before the session ends: the server needs to know who asks
    await stopPurchases();
    const { error } = await supabase.auth.signOut();
    // If the server can't be reached, still forget the session on this phone.
    if (error) await supabase.auth.signOut({ scope: 'local' });
  }, []);

  /**
   * Under 18: block this phone first, then remove any account that already exists
   * (e.g. created with Apple/Google before the age question). The server checks the
   * date itself and deletes the account; the Edge Function is a second attempt, and
   * the nightly purge removes anything left (accounts without a profile, after 48 h).
   */
  const blockForAge = useCallback(async (birthDate?: string) => {
    await saveAgeBlocked(true);
    setAgeBlocked(true);
    setSignupDraft(null);
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      if (birthDate) await supabase.rpc('check_my_age', { p_birth_date: birthDate });
      await deleteMyAccountOnServer().catch(() => undefined);
      await supabase.auth.signOut({ scope: 'local' });
    }
  }, []);

  const unblockForDevelopment = useCallback(async () => {
    await saveAgeBlocked(false);
    setAgeBlocked(false);
  }, []);

  const setLanguage = useCallback(async (next: LanguagePreference) => {
    await saveLanguagePreference(next);
    setLanguageState(next);
    await i18n.changeLanguage(resolveLanguage(next));
    // The profile's language follows (effect 4): the server needs it for notifications.
  }, []);

  const deleteAccount = useCallback(async () => {
    await deleteMyAccountOnServer();
    await stopPurchases();
    forgetAvatarUrl();
    setSignupDraft(null);
    // The account no longer exists on the server: only clear this phone.
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  const value: AuthContextValue = {
    initialized,
    session,
    profileState,
    profile: profileState.status === 'ready' ? profileState.profile : null,
    disclaimerAccepted,
    ageBlocked,
    passwordRecovery,
    language,
    signupDraft,
    setSignupDraft,
    acceptDisclaimer,
    blockForAge,
    unblockForDevelopment,
    setPasswordRecovery,
    setLanguage,
    refreshProfile,
    updateLocalProfile,
    signOut,
    deleteAccount,
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
