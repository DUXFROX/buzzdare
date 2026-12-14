// =============================================================================
// sync-subscription — the app calls it right after a purchase or a restore
// (and once at start-up when the store says the user has a subscription), so
// the new plan works at once without waiting for RevenueCat's webhook.
//
// Called with the user's session token (platform JWT check on). It only ever
// syncs the caller, at most once every 10 seconds (public.claim_store_sync).
// =============================================================================
import { adminClient, corsHeaders, json } from '../_shared/admin.ts';
import { revenueCatConfig, storePlan } from '../_shared/revenuecat.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ error: 'NOT_AUTHENTICATED' }, 401);

  const admin = adminClient();
  if (!admin) {
    console.error('sync-subscription: missing SUPABASE_URL or server key');
    return json({ error: 'SERVER_MISCONFIGURED' }, 500);
  }
  const config = revenueCatConfig();
  if (!config) return json({ error: 'SUBSCRIPTIONS_NOT_CONFIGURED' }, 503);

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const userId = userData?.user?.id;
  if (userError || !userId) return json({ error: 'NOT_AUTHENTICATED' }, 401);

  const { data: allowed, error: throttleError } = await admin.rpc('claim_store_sync', { p_user_id: userId });
  if (throttleError) {
    console.error('sync-subscription: throttle failed:', throttleError.message);
    return json({ error: 'SYNC_FAILED' }, 500);
  }
  if (allowed !== true) return json({ error: 'TOO_MANY_REQUESTS' }, 429);

  try {
    const plan = await storePlan(config, userId);
    const { data: result, error } = await admin.rpc('apply_store_plan', {
      p_user_id: userId,
      p_tier: plan.tier,
      p_expires_at: plan.expiresAt,
    });
    if (error) throw new Error(error.message);
    return json({ ok: true, store_tier: plan.tier, expires_at: plan.expiresAt, result: String(result) });
  } catch (e) {
    console.error('sync-subscription: failed:', e instanceof Error ? e.message : String(e));
    return json({ error: 'SYNC_FAILED' }, 502);
  }
});
