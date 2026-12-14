// =============================================================================
// revenuecat-webhook — RevenueCat calls it after every purchase, renewal,
// cancellation, expiration, transfer… (Dashboard → Integrations → Webhooks).
//
// It does not trust the event's content: for each user named in the event it
// asks RevenueCat's API for their active entitlements, then writes the plan
// (public.apply_store_plan). So a fake call can at most trigger a re-check.
//
// Deployed WITHOUT the platform's JWT check (RevenueCat has no Supabase token):
// the Authorization header must equal the secret REVENUECAT_WEBHOOK_AUTH.
// An error answer (500) makes RevenueCat retry later.
// =============================================================================
import { adminClient, json } from '../_shared/admin.ts';
import { customerIdsOf, revenueCatConfig, sameSecret, storePlan } from '../_shared/revenuecat.ts';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const secret = Deno.env.get('REVENUECAT_WEBHOOK_AUTH') ?? '';
  const config = revenueCatConfig();
  const admin = adminClient();
  if (!secret || !config || !admin) {
    console.error('revenuecat-webhook: missing REVENUECAT_WEBHOOK_AUTH, REVENUECAT_API_KEY / _PROJECT_ID or server key');
    return json({ error: 'SERVER_MISCONFIGURED' }, 500);
  }
  if (!sameSecret(req.headers.get('Authorization'), secret)) return json({ error: 'UNAUTHORIZED' }, 401);

  let event: Record<string, unknown> | null = null;
  try {
    const body = (await req.json()) as { event?: unknown };
    event = body.event && typeof body.event === 'object' ? (body.event as Record<string, unknown>) : null;
  } catch {
    event = null;
  }
  if (!event) return json({ error: 'BAD_REQUEST' }, 400);

  const ids = customerIdsOf(event);
  for (const id of ids) {
    try {
      const plan = await storePlan(config, id);
      const { error } = await admin.rpc('apply_store_plan', {
        p_user_id: id,
        p_tier: plan.tier,
        p_expires_at: plan.expiresAt,
      });
      if (error) throw new Error(error.message);
    } catch (e) {
      console.error('revenuecat-webhook: sync failed:', e instanceof Error ? e.message : String(e));
      return json({ error: 'SYNC_FAILED' }, 500);
    }
  }
  // No user ids in the logs (pseudonymous, but not needed).
  console.log(`revenuecat-webhook: ${String(event.type ?? 'event')} (${String(event.environment ?? '?')}), ${ids.length} user(s) synced`);
  return json({ ok: true, users: ids.length });
});
