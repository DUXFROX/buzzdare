/**
 * Subscriptions (milestone 4), through RevenueCat.
 *
 * The phone only buys; the server decides. After a purchase or a restore, the
 * app asks the server to check with RevenueCat (Edge Function
 * `sync-subscription`), which writes the plan used by every game rule. The
 * RevenueCat webhook does the same for renewals, cancellations and expirations.
 *
 * Keys (all public, see src/lib/config.ts):
 *   - Expo Go: the Test Store key only (store keys make the SDK refuse to start);
 *   - development builds: the Test Store key when EXPO_PUBLIC_REVENUECAT_USE_TEST_STORE=true,
 *     otherwise the App Store / Google Play key;
 *   - release builds: always the App Store / Google Play key;
 *   - web: no store.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import Purchases, {
  type CustomerInfo,
  LOG_LEVEL,
  PURCHASES_ERROR_CODE,
  type PurchasesPackage,
  STORE_REPLACEMENT_MODE,
} from 'react-native-purchases';

import { config } from '@/lib/config';
import { supabase } from '@/lib/supabase';

export type PaidTier = 'standard' | 'premium';
export const ENTITLEMENTS: readonly PaidTier[] = ['standard', 'premium'];

export type StoreSetup = { key: string; testStore: boolean };

type KeySet = { ios: string; android: string; test: string; useTestStore: boolean };

/** Which key this app uses here, or null when purchases are not possible. Pure (tested). */
export function storeSetup(keys: KeySet, os: string, expoGo: boolean, dev: boolean): StoreSetup | null {
  if (os === 'web') return null;
  const test = keys.test.trim();
  if (expoGo) return test ? { key: test, testStore: true } : null;
  if (dev && keys.useTestStore && test) return { key: test, testStore: true };
  const storeKey = (os === 'ios' ? keys.ios : os === 'android' ? keys.android : '').trim();
  return storeKey ? { key: storeKey, testStore: false } : null;
}

function currentSetup(): StoreSetup | null {
  const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  return storeSetup(config.revenueCat, Platform.OS, expoGo, __DEV__);
}

export function purchasesAvailable(): boolean {
  return currentSetup() !== null;
}

let signedInAs: string | null = null;

function devLog(message: string, error?: unknown) {
  if (__DEV__)
    console.log(`[purchases] ${message}${error ? `: ${error instanceof Error ? error.message : String(error)}` : ''}`);
}

/** Connects the store to this player (their Supabase id is their RevenueCat id). */
export async function startPurchases(userId: string): Promise<boolean> {
  const setup = currentSetup();
  if (!setup) return false;
  try {
    if (signedInAs === userId) return true;
    if (await Purchases.isConfigured()) {
      await Purchases.logIn(userId);
    } else {
      if (__DEV__) await Purchases.setLogLevel(LOG_LEVEL.WARN);
      Purchases.configure({ apiKey: setup.key, appUserID: userId });
    }
    signedInAs = userId;
    return true;
  } catch (e) {
    devLog('not available', e);
    return false;
  }
}

/** On sign-out: the next player on this phone does not inherit the purchases' session. */
export async function stopPurchases(): Promise<void> {
  if (!signedInAs) return;
  signedInAs = null;
  try {
    if (!(await Purchases.isAnonymous())) await Purchases.logOut();
  } catch (e) {
    devLog('log out failed', e);
  }
}

export type PlanOffer = {
  tier: PaidTier;
  pkg: PurchasesPackage;
  /** Store price, already formatted in the player's currency ("5,00 €"). */
  price: string;
  /** Free trial length in days (null: no trial, or not eligible). */
  trialDays: number | null;
};

/** Package -> plan: package or product identifiers contain "standard" or "premium". */
export function tierOfPackage(pkg: { identifier: string; product: { identifier: string } }): PaidTier | null {
  const id = `${pkg.identifier} ${pkg.product.identifier}`.toLowerCase();
  if (id.includes('premium')) return 'premium';
  if (id.includes('standard')) return 'standard';
  return null;
}

/** A free introductory period, in days ("3 days free"). */
export function trialDaysOf(
  intro: { price: number; periodUnit: string; periodNumberOfUnits: number; cycles?: number } | null | undefined,
): number | null {
  if (!intro || intro.price !== 0) return null;
  const units = intro.periodNumberOfUnits * Math.max(1, intro.cycles ?? 1);
  const perUnit: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
  const days = (perUnit[intro.periodUnit] ?? 0) * units;
  return days > 0 ? days : null;
}

/** The plans for sale (store prices), Standard first. Empty when the store has none. */
export async function loadOffers(): Promise<PlanOffer[]> {
  const offerings = await Purchases.getOfferings();
  const offers = new Map<PaidTier, PlanOffer>();
  for (const pkg of offerings.current?.availablePackages ?? []) {
    const tier = tierOfPackage(pkg);
    if (!tier || offers.has(tier)) continue;
    offers.set(tier, { tier, pkg, price: pkg.product.priceString, trialDays: trialDaysOf(pkg.product.introPrice) });
  }
  return ENTITLEMENTS.flatMap((tier) => (offers.has(tier) ? [offers.get(tier) as PlanOffer] : []));
}

export type PurchaseOutcome = 'done' | 'cancelled' | 'pending';

function errorCode(e: unknown): string | null {
  return e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : null;
}

/** Google Play needs the old product to replace it (Standard -> Premium); the App Store does it itself. */
async function productToReplace(tier: PaidTier): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  const info: CustomerInfo = await Purchases.getCustomerInfo();
  const other = info.entitlements.active[tier === 'premium' ? 'standard' : 'premium'];
  return other?.productIdentifier ?? null;
}

/** Buys a plan, then makes the server take it into account. */
export async function buy(offer: PlanOffer): Promise<PurchaseOutcome> {
  try {
    const oldProduct = await productToReplace(offer.tier);
    await Purchases.purchasePackage(
      offer.pkg,
      null,
      oldProduct
        ? { oldProductIdentifier: oldProduct, replacementMode: STORE_REPLACEMENT_MODE.WITH_TIME_PRORATION }
        : null,
    );
  } catch (e) {
    const code = errorCode(e);
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
    throw e;
  }
  await syncPlanWithServer();
  return 'done';
}

/** "Restore purchases" (new phone, reinstall). */
export async function restore(): Promise<void> {
  await Purchases.restorePurchases();
  await syncPlanWithServer();
}

/** Asks the server to check this player's subscription with RevenueCat now. */
export async function syncPlanWithServer(): Promise<void> {
  const { error } = await supabase.functions.invoke('sync-subscription', { body: {} });
  if (error) throw error;
}

/** At start-up: if the store says this player subscribed, make sure the server knows. */
export async function syncIfSubscribed(): Promise<void> {
  try {
    const info = await Purchases.getCustomerInfo();
    if (Object.keys(info.entitlements.active).length > 0) await syncPlanWithServer();
  } catch (e) {
    devLog('start-up sync skipped', e);
  }
}

/**
 * If the store says this player has a better plan than the server knows (a renewal
 * whose message is late, a missed webhook…), asks the server to check it now.
 * Returns true when a sync was made (reload the plan then).
 */
export async function catchUpServerPlan(serverTier: 'free' | PaidTier): Promise<boolean> {
  if (serverTier === 'premium' || !signedInAs) return false;
  try {
    const active = (await Purchases.getCustomerInfo()).entitlements.active;
    const storeHasMore = serverTier === 'free' ? Object.keys(active).length > 0 : 'premium' in active;
    if (!storeHasMore) return false;
    await syncPlanWithServer();
    return true;
  } catch (e) {
    devLog('catch-up sync skipped', e);
    return false;
  }
}

/** Store page to change or cancel the subscription (null: nothing to manage here). */
export async function managementUrl(): Promise<string | null> {
  try {
    return (await Purchases.getCustomerInfo()).managementURL;
  } catch {
    return null;
  }
}
