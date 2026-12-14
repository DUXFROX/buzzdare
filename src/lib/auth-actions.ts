import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { parseAuthCallbackUrl } from './auth-url';
import { supabase } from './supabase';

// Lets the Google popup close itself when the app runs in a web browser (no effect on phones).
WebBrowser.maybeCompleteAuthSession();

/** Where Supabase sends people back after Google sign-in or an email link. */
export const authCallbackUrl = () => Linking.createURL('/auth-callback');
export const passwordResetUrl = () => Linking.createURL('/reset-password');

export class AuthCallbackError extends Error {}

// ---------------------------------------------------------------------------
// Email + password
// ---------------------------------------------------------------------------

/** Returns true if the user is signed in right away, false if they must confirm their email first. */
export async function signUpWithEmail(email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: authCallbackUrl() },
  });
  if (error) throw error;
  return Boolean(data.session);
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

/** 6-digit code from the confirmation email (needs the code in the email template, see README). */
export async function confirmEmailWithCode(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw error;
}

export async function resendConfirmationEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: authCallbackUrl() },
  });
  if (error) throw error;
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: passwordResetUrl() });
  if (error) throw error;
}

/** 6-digit code from the password-reset email. Signs the user in for a password change. */
export async function verifyPasswordResetCode(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' });
  if (error) throw error;
}

export async function setNewPassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Links coming back into the app (Google, email confirmation, password reset)
// ---------------------------------------------------------------------------

// A one-time code can reach the app twice on Android (browser session + router):
// both callers share the same exchange instead of the second one failing.
const exchanges = new Map<string, Promise<void>>();

function exchangeOnce(code: string): Promise<void> {
  let exchange = exchanges.get(code);
  if (!exchange) {
    exchange = supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) throw error;
    });
    exchanges.set(code, exchange);
  }
  return exchange;
}

/** Finishes a sign-in from a callback URL. Safe to call twice for the same URL. */
export async function completeAuthFromUrl(url: string): Promise<void> {
  const params = parseAuthCallbackUrl(url);
  if (params.error) throw new AuthCallbackError(params.errorDescription ?? params.error);

  if (params.code) {
    await exchangeOnce(params.code);
    return;
  }

  if (params.accessToken && params.refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: params.accessToken,
      refresh_token: params.refreshToken,
    });
    if (error) throw error;
  }
}

// ---------------------------------------------------------------------------
// Google (through the browser: works in Expo Go and in real builds)
// ---------------------------------------------------------------------------

/** Returns false if the user closed the Google window. */
export async function signInWithGoogle(): Promise<boolean> {
  const redirectTo = authCallbackUrl();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;
  if (!data?.url) throw new AuthCallbackError('No sign-in URL');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return false;
  await completeAuthFromUrl(result.url);
  return true;
}

// ---------------------------------------------------------------------------
// Apple (native sheet, iOS only)
// ---------------------------------------------------------------------------

export async function isAppleSignInAvailable(): Promise<boolean> {
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Sign in with Apple. A random "nonce" protects against replayed tokens:
 * Apple receives its SHA-256 hash, Supabase receives the original to compare.
 * Throws an error with code ERR_REQUEST_CANCELED if the user closes the sheet.
 */
export async function signInWithApple(): Promise<void> {
  const rawNonce = `${Crypto.randomUUID()}${Crypto.randomUUID()}`;
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    nonce: hashedNonce,
  });
  if (!credential.identityToken) throw new AuthCallbackError('Apple did not return an identity token');

  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: rawNonce,
  });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Account deletion (Edge Function supabase/functions/delete-account)
// ---------------------------------------------------------------------------

export async function deleteMyAccountOnServer(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: true } });
  if (error) throw error;
}
