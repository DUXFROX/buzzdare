// =============================================================================
// delete-account — permanently deletes the signed-in user's account.
//
// Required by Apple (App Store guideline 5.1.1(v)) and by the GDPR.
// Called by the app with the user's session token:
//   supabase.functions.invoke('delete-account', { body: { confirm: true } })
//
// Steps:
//   1. Check who is calling (their access token is verified by Supabase Auth).
//   2. Delete their files in Storage (profile photos). Storage files must be
//      deleted through the Storage API: deleting rows with SQL would leave the
//      files behind.
//   3. Forget them at RevenueCat (subscriptions, milestone 4), if configured.
//      This does not cancel a store subscription: the app tells the user to
//      cancel it in the App Store / Google Play first.
//   4. Delete the auth user. Every table row linked to them disappears with it
//      ("on delete cascade" in the migrations).
//
// TODO (milestone 7, before App Store submission): for accounts created with
// Sign in with Apple, also revoke the Apple token (Apple REST API /auth/revoke).
// =============================================================================
import { createClient } from '@supabase/supabase-js';

import { deleteCustomer, revenueCatConfig } from '../_shared/revenuecat.ts';

// Every bucket where a user's files live under a folder named after their id.
const USER_FOLDER_BUCKETS = ['avatars'];
const PAGE_SIZE = 100;
// Normal users have 1 photo (3 at most, see the storage quota): this limit only stops runaway loops.
const MAX_PAGES = 1000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// Admin key: the new secret key (sb_secret_...) if the project has one,
// otherwise the legacy service_role key. Both are injected by Supabase.
function adminKey(): string {
  const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (secretKeys) {
    try {
      const parsed = JSON.parse(secretKeys) as Record<string, string>;
      const key = parsed.default ?? Object.values(parsed)[0];
      if (key) return key;
    } catch {
      // Fall through to the other variables.
    }
  }
  return Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ error: 'NOT_AUTHENTICATED' }, 401);

  let body: { confirm?: unknown } | null = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (body?.confirm !== true) return json({ error: 'CONFIRMATION_REQUIRED' }, 400);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const key = adminKey();
  if (!supabaseUrl || !key) {
    console.error('delete-account: missing SUPABASE_URL or admin key');
    return json({ error: 'SERVER_MISCONFIGURED' }, 500);
  }

  const admin = createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Who is calling? (Supabase Auth checks the token's signature and expiry.)
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const userId = userData?.user?.id;
  if (userError || !userId) return json({ error: 'NOT_AUTHENTICATED' }, 401);

  // 2. Delete the user's files, page by page, until the folder is empty.
  //    If anything is left, stop here: the account is only deleted once no file remains.
  for (const bucket of USER_FOLDER_BUCKETS) {
    let empty = false;
    for (let page = 0; page < MAX_PAGES && !empty; page++) {
      const { data: files, error: listError } = await admin.storage
        .from(bucket)
        .list(userId, { limit: PAGE_SIZE });
      if (listError) {
        console.error(`delete-account: cannot list ${bucket}`, listError.message);
        return json({ error: 'STORAGE_CLEANUP_FAILED' }, 500);
      }
      if (!files || files.length === 0) {
        empty = true;
        break;
      }
      const paths = files.map((file) => `${userId}/${file.name}`);
      const { error: removeError } = await admin.storage.from(bucket).remove(paths);
      if (removeError) {
        console.error(`delete-account: cannot remove files from ${bucket}`, removeError.message);
        return json({ error: 'STORAGE_CLEANUP_FAILED' }, 500);
      }
    }
    if (!empty) {
      console.error(`delete-account: files remain in ${bucket}`);
      return json({ error: 'STORAGE_CLEANUP_INCOMPLETE' }, 500);
    }
  }

  // 3. RevenueCat customer (GDPR). A failure is logged but does not block the deletion.
  const revenueCat = revenueCatConfig();
  if (revenueCat) {
    try {
      await deleteCustomer(revenueCat, userId);
    } catch (e) {
      console.error('delete-account: RevenueCat customer not deleted:', e instanceof Error ? e.message : String(e));
    }
  }

  // 4. Delete the account itself (hard delete).
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    console.error('delete-account: cannot delete user', deleteError.message);
    return json({ error: 'DELETE_FAILED' }, 500);
  }

  return json({ ok: true });
});
