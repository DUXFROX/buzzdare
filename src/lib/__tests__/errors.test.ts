import { errorKey, isUserCancellation } from '../errors';

describe('errorKey', () => {
  it('translates our database codes', () => {
    expect(errorKey({ message: 'INVALID_PSEUDO', code: '22023' })).toBe('errors.server.INVALID_PSEUDO');
    expect(errorKey({ message: 'TERMS_NOT_ACCEPTED' })).toBe('errors.server.TERMS_NOT_ACCEPTED');
  });
  it('translates Supabase Auth codes', () => {
    expect(errorKey({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('errors.invalidCredentials');
    expect(errorKey({ code: 'over_email_send_rate_limit' })).toBe('errors.rateLimited');
    expect(errorKey({ code: 'email_address_not_authorized' })).toBe('errors.emailNotAuthorized');
  });
  it('falls back on known messages', () => {
    expect(errorKey({ message: 'Email not confirmed' })).toBe('errors.emailNotConfirmed');
  });
  it('recognises network problems', () => {
    expect(errorKey(new TypeError('Network request failed'))).toBe('errors.network');
    expect(errorKey({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' })).toBe('errors.network');
  });
  it('has a generic message for the rest', () => {
    expect(errorKey(new Error('something odd'))).toBe('errors.generic');
    expect(errorKey(null)).toBe('errors.generic');
  });
});

describe('isUserCancellation', () => {
  it('detects Apple/Google sheets closed by the user', () => {
    expect(isUserCancellation({ code: 'ERR_REQUEST_CANCELED' })).toBe(true);
    expect(isUserCancellation({ message: 'The user canceled the authorization attempt' })).toBe(true);
    expect(isUserCancellation({ code: 'invalid_credentials' })).toBe(false);
  });
});
