/**
 * Turns any error (Supabase Auth, database RPC, Edge Function, network) into
 * a translation key, so the user always sees a clear, translated message.
 */

/** Stable codes raised by our SQL functions (see supabase/migrations). */
const SERVER_CODES = [
  'NOT_AUTHENTICATED',
  'INVALID_BIRTH_DATE',
  'ADULT_CONFIRMATION_REQUIRED',
  'TERMS_NOT_ACCEPTED',
  'INVALID_PSEUDO',
  'INVALID_GENDER',
  'INVALID_LOCALE',
  'INVALID_AVATAR_PATH',
  'AVATAR_NOT_FOUND',
  'PROFILE_NOT_FOUND',
  // Milestone 2: games and lobby
  'PROFILE_REQUIRED',
  'INVALID_GAME_OPTIONS',
  'ALREADY_IN_GAME',
  'PLAN_REQUIRED_STANDARD',
  'PLAN_REQUIRED_PREMIUM',
  'NO_CODE_AVAILABLE',
  'NOT_GAME_ADMIN',
  'GAME_NOT_IN_LOBBY',
  'NOT_ENOUGH_PLAYERS',
  'COUPLE_NEEDS_TWO',
  'TOO_MANY_PLAYERS',
  'NOT_A_MEMBER',
  'REMOVED_FROM_GAME',
  'ADMIN_MUST_CANCEL',
  'CANNOT_REMOVE_SELF',
  // Milestone 3: dares
  'CHALLENGE_NOT_FOUND',
  'GAME_NOT_RUNNING',
  'CHALLENGE_NOT_AVAILABLE',
  'CHALLENGE_EXPIRED',
  'INVALID_ANSWER',
  'JOKER_ALREADY_USED',
  'NO_OTHER_CHALLENGE',
  'CANNOT_VALIDATE_OWN',
  'INVALID_PUSH_TOKEN',
  // Milestone 6: pause, the admin sends dares, duels. Longer codes first: a code
  // is found inside the message, and "NOT_PLAYING" is part of "PLAYER_NOT_PLAYING".
  'PLAYER_NOT_PLAYING',
  'NOT_PLAYING',
  'PAUSE_NOT_AVAILABLE',
  'ADMIN_CANNOT_SEND',
  'ADMIN_CANNOT_WRITE',
  'PLAYER_PAUSED',
  'PLAYER_BUSY',
  'PLAYER_COOLDOWN',
  'NO_DARE_AVAILABLE',
  'CANNOT_WRITE_FOR_SELF',
  'DARE_TEXT_TOO_SHORT',
  'DARE_TEXT_TOO_LONG',
  'DARE_TEXT_NOT_ALLOWED',
  'DUEL_SETTLED_BY_PLAYERS',
  // Milestone 7: safety (report, block, moderation of written dares).
  'PLAYER_NOT_AVAILABLE',
  'GAME_NOT_AVAILABLE',
  'INVALID_REPORT',
  'WRITING_SUSPENDED',
] as const;

/** Supabase Auth error codes we explain to the user. */
const AUTH_CODES: Record<string, string> = {
  invalid_credentials: 'errors.invalidCredentials',
  email_not_confirmed: 'errors.emailNotConfirmed',
  user_already_exists: 'errors.userExists',
  email_exists: 'errors.userExists',
  weak_password: 'errors.weakPassword',
  over_email_send_rate_limit: 'errors.rateLimited',
  over_request_rate_limit: 'errors.rateLimited',
  otp_expired: 'errors.codeInvalid',
  same_password: 'errors.samePassword',
  email_address_invalid: 'errors.invalidEmail',
  email_address_not_authorized: 'errors.emailNotAuthorized',
  signup_disabled: 'errors.signupDisabled',
  provider_disabled: 'errors.providerDisabled',
  session_not_found: 'errors.sessionExpired',
  refresh_token_not_found: 'errors.sessionExpired',
  user_not_found: 'errors.sessionExpired',
};

type ErrorLike = { code?: unknown; message?: unknown; name?: unknown; status?: unknown };

function asErrorLike(error: unknown): ErrorLike {
  return typeof error === 'object' && error !== null ? (error as ErrorLike) : {};
}

export function isNetworkError(error: unknown): boolean {
  const { name, message } = asErrorLike(error);
  const text = `${String(name ?? '')} ${String(message ?? '')}`;
  return /network request failed|failed to fetch|networkerror|fetch failed|AuthRetryableFetchError|FunctionsFetchError|timeout/i.test(
    text,
  );
}

export function errorKey(error: unknown): string {
  if (!error) return 'errors.generic';
  if (isNetworkError(error)) return 'errors.network';

  const { code, message } = asErrorLike(error);
  const text = typeof message === 'string' ? message : '';

  const serverCode = SERVER_CODES.find((c) => text === c || text.startsWith(`${c}:`) || text.includes(c));
  if (serverCode) return `errors.server.${serverCode}`;

  if (typeof code === 'string' && AUTH_CODES[code]) return AUTH_CODES[code];

  // Older Supabase versions only send a message.
  if (/invalid login credentials/i.test(text)) return 'errors.invalidCredentials';
  if (/email not confirmed/i.test(text)) return 'errors.emailNotConfirmed';
  if (/already registered/i.test(text)) return 'errors.userExists';
  if (/token has expired or is invalid/i.test(text)) return 'errors.codeInvalid';
  if (/not authorized/i.test(text) && /email/i.test(text)) return 'errors.emailNotAuthorized';

  return 'errors.generic';
}

/** True when the user closed the Apple/Google sheet themselves: not an error to show. */
export function isUserCancellation(error: unknown): boolean {
  const { code, message } = asErrorLike(error);
  return code === 'ERR_REQUEST_CANCELED' || code === 'ERR_CANCELED' || /cancel/i.test(String(message ?? ''));
}
