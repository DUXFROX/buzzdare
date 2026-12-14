/**
 * App configuration read from environment variables (see .env.example).
 * Expo inlines EXPO_PUBLIC_* values at build time: they must be accessed
 * with the full `process.env.EXPO_PUBLIC_...` expression, never destructured.
 * Never put a secret here: everything in EXPO_PUBLIC_* ends up inside the app.
 */
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  appleSignInEnabled: process.env.EXPO_PUBLIC_ENABLE_APPLE_SIGN_IN === 'true',
  googleSignInEnabled: process.env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN === 'true',
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@example.com',
  // RevenueCat public SDK keys (subscriptions, milestone 4). Public by design.
  revenueCat: {
    ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '',
    android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '',
    // Test Store key (test_...): Expo Go always, development builds when useTestStore is on.
    // A release build crashes on purpose with this key: it is never used there.
    test: process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY ?? '',
    useTestStore: process.env.EXPO_PUBLIC_REVENUECAT_USE_TEST_STORE === 'true',
  },
};

/** True when .env holds real Supabase values (not the placeholders). */
export const isSupabaseConfigured =
  /^https:\/\/.+/.test(config.supabaseUrl) &&
  !config.supabaseUrl.includes('YOUR-PROJECT-REF') &&
  config.supabasePublishableKey.length > 20 &&
  !config.supabasePublishableKey.includes('REPLACE_ME');
