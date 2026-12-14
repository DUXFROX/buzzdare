/**
 * Reads what Supabase puts in the URL when it sends the user back to the app
 * (Google sign-in, email confirmation link, password reset link).
 * Values can be in the query (?code=...) or in the fragment (#access_token=...).
 */
export type AuthCallbackParams = {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  type?: string;
  error?: string;
  errorDescription?: string;
};

function readPairs(part: string, into: Record<string, string>) {
  for (const pair of part.split('&')) {
    if (!pair) continue;
    const index = pair.indexOf('=');
    const rawKey = index === -1 ? pair : pair.slice(0, index);
    const rawValue = index === -1 ? '' : pair.slice(index + 1);
    try {
      into[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue.replace(/\+/g, ' '));
    } catch {
      // Ignore malformed pieces instead of failing the whole sign-in.
    }
  }
}

export function parseAuthCallbackUrl(url: string): AuthCallbackParams {
  const values: Record<string, string> = {};
  const hashIndex = url.indexOf('#');
  const beforeHash = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? '' : url.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf('?');
  if (queryIndex !== -1) readPairs(beforeHash.slice(queryIndex + 1), values);
  readPairs(fragment, values);

  return {
    code: values.code || undefined,
    accessToken: values.access_token || undefined,
    refreshToken: values.refresh_token || undefined,
    type: values.type || undefined,
    error: values.error || values.error_code || undefined,
    errorDescription: values.error_description || undefined,
  };
}
