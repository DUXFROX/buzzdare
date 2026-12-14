import { storeSetup, tierOfPackage, trialDaysOf } from '../subscriptions';

// Hoisted by Jest: no native store and no network in unit tests.
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {},
  LOG_LEVEL: { WARN: 'WARN' },
  PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1', PAYMENT_PENDING_ERROR: '20' },
  STORE_REPLACEMENT_MODE: { WITH_TIME_PRORATION: 'WITH_TIME_PRORATION' },
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const keys = { ios: 'appl_ios', android: 'goog_android', test: 'test_key', useTestStore: false };

describe('subscriptions', () => {
  it('picks the right RevenueCat key for each kind of app', () => {
    expect(storeSetup(keys, 'web', false, true)).toBeNull();
    // Expo Go: Test Store only (store keys make the SDK refuse to start there).
    expect(storeSetup(keys, 'ios', true, true)).toEqual({ key: 'test_key', testStore: true });
    expect(storeSetup({ ...keys, test: '' }, 'ios', true, true)).toBeNull();
    // Development build: the store, unless the Test Store is asked for.
    expect(storeSetup(keys, 'ios', false, true)).toEqual({ key: 'appl_ios', testStore: false });
    expect(storeSetup({ ...keys, useTestStore: true }, 'android', false, true)).toEqual({
      key: 'test_key',
      testStore: true,
    });
    // Release build: never the Test Store key (the SDK would crash on purpose).
    expect(storeSetup({ ...keys, useTestStore: true }, 'android', false, false)).toEqual({
      key: 'goog_android',
      testStore: false,
    });
    expect(storeSetup({ ...keys, ios: ' ' }, 'ios', false, false)).toBeNull();
  });

  it('recognises the plan of a store package', () => {
    expect(tierOfPackage({ identifier: 'standard', product: { identifier: 'buzzdare_standard_monthly' } })).toBe(
      'standard',
    );
    expect(tierOfPackage({ identifier: '$rc_monthly', product: { identifier: 'buzzdare_premium_monthly' } })).toBe(
      'premium',
    );
    expect(tierOfPackage({ identifier: '$rc_annual', product: { identifier: 'coins' } })).toBeNull();
  });

  it('reads a free trial, ignores paid intro prices', () => {
    expect(trialDaysOf({ price: 0, periodUnit: 'DAY', periodNumberOfUnits: 3, cycles: 1 })).toBe(3);
    expect(trialDaysOf({ price: 0, periodUnit: 'WEEK', periodNumberOfUnits: 1, cycles: 1 })).toBe(7);
    expect(trialDaysOf({ price: 0.99, periodUnit: 'MONTH', periodNumberOfUnits: 1, cycles: 1 })).toBeNull();
    expect(trialDaysOf(null)).toBeNull();
  });
});
