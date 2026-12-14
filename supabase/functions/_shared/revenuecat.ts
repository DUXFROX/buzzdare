// =============================================================================
// RevenueCat, seen from the server (REST API v2).
//
// The server never trusts the app about subscriptions: it asks RevenueCat which
// entitlements ("standard", "premium") a customer has right now. The customer id
// is the Supabase user id (the app logs in to RevenueCat with it).
//
// Secrets (Supabase → Edge Functions → Secrets), never in the app:
//   REVENUECAT_API_KEY     a v2 secret key with the permissions
//                          customer_information:customers:read_write and
//                          project_configuration:entitlements:read
//   REVENUECAT_PROJECT_ID  the project id (proj...)
// =============================================================================

export type Tier = 'free' | 'standard' | 'premium';
export type StorePlan = { tier: Tier; expiresAt: string | null };
export type RevenueCatConfig = { apiKey: string; projectId: string };
type Fetch = typeof fetch;

const API = 'https://api.revenuecat.com/v2';
const MAX_PAGES = 10;
const KEYS_CACHE_MS = 10 * 60 * 1000;

export class RevenueCatError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function revenueCatConfig(get: (name: string) => string | undefined = (n) => Deno.env.get(n)): RevenueCatConfig | null {
  const apiKey = get('REVENUECAT_API_KEY')?.trim();
  const projectId = get('REVENUECAT_PROJECT_ID')?.trim();
  return apiKey && projectId ? { apiKey, projectId } : null;
}

/** "/v2/projects/proj1/customers/x/...?starting_after=y" -> "/customers/x/...?starting_after=y" */
function withinProject(nextPage: string): string {
  return nextPage.replace(/^.*?\/projects\/[^/]+/, '');
}

function request(config: RevenueCatConfig, path: string, init: RequestInit = {}, fetcher: Fetch = fetch) {
  return fetcher(`${API}/projects/${encodeURIComponent(config.projectId)}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.apiKey}`, Accept: 'application/json' },
  });
}

let keysCache: { at: number; projectId: string; keys: Map<string, string> } | null = null;

/** Entitlement id (entl...) -> lookup key ("standard", "premium"), cached for 10 minutes. */
export async function entitlementKeys(config: RevenueCatConfig, fetcher: Fetch = fetch): Promise<Map<string, string>> {
  if (keysCache && keysCache.projectId === config.projectId && Date.now() - keysCache.at < KEYS_CACHE_MS) {
    return keysCache.keys;
  }
  const keys = new Map<string, string>();
  let path: string | null = '/entitlements?limit=100';
  for (let page = 0; path && page < MAX_PAGES; page++) {
    const res = await request(config, path, {}, fetcher);
    if (!res.ok) throw new RevenueCatError(`entitlements: HTTP ${res.status}`, res.status);
    const body = (await res.json()) as { items?: { id?: string; lookup_key?: string }[]; next_page?: string | null };
    for (const item of body.items ?? []) {
      if (item.id && item.lookup_key) keys.set(item.id, item.lookup_key);
    }
    path = body.next_page ? withinProject(body.next_page) : null;
  }
  keysCache = { at: Date.now(), projectId: config.projectId, keys };
  return keys;
}

/** The customer's active entitlements (an unknown customer has none). */
export async function activeEntitlements(
  config: RevenueCatConfig,
  customerId: string,
  fetcher: Fetch = fetch,
): Promise<{ id: string; expiresAt: number | null }[]> {
  const found: { id: string; expiresAt: number | null }[] = [];
  let path: string | null = `/customers/${encodeURIComponent(customerId)}/active_entitlements?limit=100`;
  for (let page = 0; path && page < MAX_PAGES; page++) {
    const res = await request(config, path, {}, fetcher);
    if (res.status === 404) return [];
    if (!res.ok) throw new RevenueCatError(`active entitlements: HTTP ${res.status}`, res.status);
    const body = (await res.json()) as {
      items?: { entitlement_id?: string; expires_at?: number | null }[];
      next_page?: string | null;
    };
    for (const item of body.items ?? []) {
      if (item.entitlement_id) found.push({ id: item.entitlement_id, expiresAt: item.expires_at ?? null });
    }
    path = body.next_page ? withinProject(body.next_page) : null;
  }
  return found;
}

/** The best plan among active entitlements, and when it ends (null: no end date). */
export function planFrom(active: { key: string | undefined; expiresAt: number | null }[], now = Date.now()): StorePlan {
  const live = active.filter((e) => e.expiresAt === null || e.expiresAt > now);
  for (const tier of ['premium', 'standard'] as const) {
    const matches = live.filter((e) => e.key === tier);
    if (matches.length > 0) {
      if (matches.some((e) => e.expiresAt === null)) return { tier, expiresAt: null };
      const end = Math.max(...matches.map((e) => e.expiresAt as number));
      return { tier, expiresAt: new Date(end).toISOString() };
    }
  }
  return { tier: 'free', expiresAt: null };
}

/** What RevenueCat says about this customer right now. */
export async function storePlan(config: RevenueCatConfig, customerId: string, fetcher: Fetch = fetch): Promise<StorePlan> {
  const [keys, active] = await Promise.all([
    entitlementKeys(config, fetcher),
    activeEntitlements(config, customerId, fetcher),
  ]);
  return planFrom(active.map((e) => ({ key: keys.get(e.id), expiresAt: e.expiresAt })));
}

/** GDPR: forget the customer at RevenueCat (store subscriptions are cancelled in the store, not here). */
export async function deleteCustomer(config: RevenueCatConfig, customerId: string, fetcher: Fetch = fetch): Promise<void> {
  const res = await request(config, `/customers/${encodeURIComponent(customerId)}`, { method: 'DELETE' }, fetcher);
  if (!res.ok && res.status !== 404) throw new RevenueCatError(`delete customer: HTTP ${res.status}`, res.status);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Our users (Supabase ids) named by a webhook event: buyer, aliases, transfers. */
export function customerIdsOf(event: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === 'string' && UUID.test(value)) ids.add(value.toLowerCase());
  };
  add(event.app_user_id);
  add(event.original_app_user_id);
  for (const field of ['aliases', 'transferred_from', 'transferred_to']) {
    const list = event[field];
    if (Array.isArray(list)) list.forEach(add);
  }
  return [...ids].slice(0, 20);
}

/** Constant-time check of the Authorization header RevenueCat sends with each webhook. */
export function sameSecret(header: string | null, expected: string): boolean {
  const want = expected.trim();
  if (!header || !want) return false;
  const a = new TextEncoder().encode(header.replace(/^Bearer\s+/i, '').trim());
  const b = new TextEncoder().encode(want);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
