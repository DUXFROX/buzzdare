// Run: deno test supabase/functions/_shared/revenuecat.test.ts  (no network: fake RevenueCat answers)
import {
  activeEntitlements,
  customerIdsOf,
  deleteCustomer,
  planFrom,
  revenueCatConfig,
  sameSecret,
  storePlan,
} from './revenuecat.ts';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}
function assertEquals(actual: unknown, expected: unknown, message: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${message}: expected ${b}, got ${a}`);
}

const config = { apiKey: 'sk_test', projectId: 'proj1' };
const NOW = Date.parse('2026-12-14T18:00:00Z');
const USER = '19b8de26-77c1-49f1-aa18-019a391603e2';

/** A fake RevenueCat: answers by path, records the calls. */
function fakeRevenueCat(routes: Record<string, { status?: number; body?: unknown }>) {
  const calls: { url: string; method: string; auth: string | null }[] = [];
  const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, method: init?.method ?? 'GET', auth: headers.get('Authorization') });
    const path = url.replace('https://api.revenuecat.com/v2/projects/proj1', '');
    const route = routes[path];
    if (!route) return Promise.resolve(new Response('{}', { status: 500 }));
    return Promise.resolve(new Response(JSON.stringify(route.body ?? {}), { status: route.status ?? 200 }));
  }) as typeof fetch;
  return { fetcher, calls };
}

Deno.test('config needs both the key and the project id', () => {
  assertEquals(revenueCatConfig(() => undefined), null, 'nothing set');
  assertEquals(revenueCatConfig((n) => (n === 'REVENUECAT_API_KEY' ? 'sk' : undefined)), null, 'project missing');
  assertEquals(
    revenueCatConfig((n) => ({ REVENUECAT_API_KEY: ' sk ', REVENUECAT_PROJECT_ID: 'proj1' })[n]),
    { apiKey: 'sk', projectId: 'proj1' },
    'both set (trimmed)',
  );
});

Deno.test('best plan wins, expired ones do not count', () => {
  const day = 86_400_000;
  assertEquals(planFrom([], NOW), { tier: 'free', expiresAt: null }, 'nothing active');
  assertEquals(
    planFrom([{ key: 'standard', expiresAt: NOW + 3 * day }], NOW),
    { tier: 'standard', expiresAt: new Date(NOW + 3 * day).toISOString() },
    'standard (trial)',
  );
  assertEquals(
    planFrom(
      [
        { key: 'standard', expiresAt: NOW + 30 * day },
        { key: 'premium', expiresAt: NOW + 2 * day },
      ],
      NOW,
    ).tier,
    'premium',
    'premium beats standard',
  );
  assertEquals(planFrom([{ key: 'premium', expiresAt: NOW - 1 }], NOW).tier, 'free', 'expired premium');
  assertEquals(planFrom([{ key: 'premium', expiresAt: null }], NOW), { tier: 'premium', expiresAt: null }, 'no end date');
  assertEquals(planFrom([{ key: 'something_else', expiresAt: null }], NOW).tier, 'free', 'unknown entitlement');
  assertEquals(planFrom([{ key: undefined, expiresAt: null }], NOW).tier, 'free', 'entitlement without a name');
});

Deno.test('store plan: names the entitlements and follows pages', async () => {
  const { fetcher, calls } = fakeRevenueCat({
    '/entitlements?limit=100': {
      body: { items: [{ id: 'entl_std', lookup_key: 'standard' }], next_page: '/v2/projects/proj1/entitlements?starting_after=entl_std' },
    },
    '/entitlements?starting_after=entl_std': { body: { items: [{ id: 'entl_prem', lookup_key: 'premium' }], next_page: null } },
    [`/customers/${USER}/active_entitlements?limit=100`]: {
      body: { items: [{ entitlement_id: 'entl_prem', expires_at: Date.now() + 3_600_000 }], next_page: null },
    },
  });
  const plan = await storePlan(config, USER, fetcher);
  assertEquals(plan.tier, 'premium', 'premium found through the second page of entitlements');
  assert(calls.every((c) => c.auth === 'Bearer sk_test'), 'every call sends the secret key as Bearer');
});

Deno.test('unknown customer: no entitlement; API errors are not hidden', async () => {
  const missing = fakeRevenueCat({ [`/customers/${USER}/active_entitlements?limit=100`]: { status: 404 } });
  assertEquals(await activeEntitlements(config, USER, missing.fetcher), [], '404 -> none');

  const failing = fakeRevenueCat({ [`/customers/${USER}/active_entitlements?limit=100`]: { status: 503 } });
  let failed = false;
  try {
    await activeEntitlements(config, USER, failing.fetcher);
  } catch {
    failed = true;
  }
  assert(failed, 'a 503 must throw (the webhook then answers 500 and RevenueCat retries)');
});

Deno.test('delete customer: DELETE, 404 is fine', async () => {
  const ok = fakeRevenueCat({ [`/customers/${USER}`]: { status: 404 } });
  await deleteCustomer(config, USER, ok.fetcher);
  assertEquals(ok.calls[0].method, 'DELETE', 'uses DELETE');
});

Deno.test('webhook events: only our user ids, from every field', () => {
  const ids = customerIdsOf({
    app_user_id: USER.toUpperCase(),
    original_app_user_id: '$RCAnonymousID:abc',
    aliases: [USER, '$RCAnonymousID:def', 42],
    transferred_from: ['aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'],
    transferred_to: null,
  });
  assertEquals(ids, [USER, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'], 'lower-cased, unique, anonymous ids ignored');
  assertEquals(customerIdsOf({}), [], 'empty event');
});

Deno.test('webhook secret check', () => {
  assert(sameSecret('s3cret-value', 's3cret-value'), 'raw value');
  assert(sameSecret('Bearer s3cret-value', 's3cret-value'), 'Bearer value');
  assert(!sameSecret('s3cret-valu', 's3cret-value'), 'shorter');
  assert(!sameSecret('s3cret-value!', 's3cret-value'), 'longer');
  assert(!sameSecret(null, 's3cret-value'), 'missing header');
  assert(!sameSecret('anything', ''), 'no secret configured -> always refused');
});
