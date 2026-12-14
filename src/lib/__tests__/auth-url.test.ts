import { parseAuthCallbackUrl } from '../auth-url';

describe('parseAuthCallbackUrl', () => {
  it('reads a PKCE code from the query', () => {
    expect(parseAuthCallbackUrl('buzzdare://auth-callback?code=abc-123').code).toBe('abc-123');
  });
  it('reads it from an Expo Go URL too', () => {
    expect(parseAuthCallbackUrl('exp://192.168.1.4:8081/--/auth-callback?code=xyz').code).toBe('xyz');
  });
  it('reads tokens from the fragment', () => {
    const params = parseAuthCallbackUrl('buzzdare://auth-callback#access_token=a1&refresh_token=r1&type=recovery');
    expect(params).toMatchObject({ accessToken: 'a1', refreshToken: 'r1', type: 'recovery' });
  });
  it('reads errors and decodes them', () => {
    const params = parseAuthCallbackUrl(
      'buzzdare://auth-callback?error=access_denied&error_description=Email+link+is+invalid+or+has+expired',
    );
    expect(params.error).toBe('access_denied');
    expect(params.errorDescription).toBe('Email link is invalid or has expired');
  });
  it('ignores broken pieces instead of crashing', () => {
    expect(parseAuthCallbackUrl('buzzdare://auth-callback?code=ok&bad=%E0%A4%A').code).toBe('ok');
  });
});
