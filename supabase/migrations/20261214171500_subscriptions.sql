-- =============================================================================
-- Buzzdare — Milestone 4: subscriptions (RevenueCat).
--   * Only the admin of a game needs a plan; the rules that read it are already
--     in place (private.plan_of, milestone 2).
--   * The store purchase is checked by RevenueCat. Two Edge Functions ask
--     RevenueCat for the user's active entitlements ("standard", "premium") and
--     write the result here through public.apply_store_plan, which only the
--     server key (service_role) may call:
--       - revenuecat-webhook: RevenueCat calls it on every purchase, renewal,
--         cancellation, expiration, transfer…;
--       - sync-subscription: the app calls it right after a purchase or a
--         restore, so the new plan works at once.
--   * Plans granted by hand (source 'manual', for testers) are never changed by
--     the store.
-- =============================================================================

-- Write the plan RevenueCat reports for a user. Returns what happened.
create function public.apply_store_plan(
  p_user_id    uuid,
  p_tier       public.plan_tier,
  p_expires_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source text;
begin
  if p_user_id is null or p_tier is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    return 'unknown_user';   -- deleted account, or a RevenueCat id that is not ours
  end if;
  -- Serialises concurrent syncs (webhook + app) for the same user.
  perform private.lock_user(p_user_id);

  select up.source into v_source from private.user_plans up where up.user_id = p_user_id;
  if v_source = 'manual' then
    return 'manual_kept';
  end if;

  if p_tier = 'free' or (p_expires_at is not null and p_expires_at <= now()) then
    delete from private.user_plans where user_id = p_user_id and source = 'revenuecat';
    return 'free';
  end if;

  insert into private.user_plans as up (user_id, tier, source, expires_at, updated_at)
  values (p_user_id, p_tier, 'revenuecat', p_expires_at, now())
  on conflict (user_id) do update
    set tier = excluded.tier, expires_at = excluded.expires_at, updated_at = now()
    where up.source = 'revenuecat';
  return p_tier::text;
end;
$$;
comment on function public.apply_store_plan(uuid, public.plan_tier, timestamptz) is
  'Server only (service_role): the plan RevenueCat reports for a user.';

revoke all on function public.apply_store_plan(uuid, public.plan_tier, timestamptz) from public, anon, authenticated;
grant execute on function public.apply_store_plan(uuid, public.plan_tier, timestamptz) to service_role;

-- The caller's plan, with where it comes from and until when (for the plans screen).
-- Replaces the milestone 2 version; its privileges are kept.
create or replace function public.get_my_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_tier public.plan_tier := private.plan_of(v_uid);
  v_row  private.user_plans%rowtype;
begin
  if v_tier <> 'free' then
    select * into v_row from private.user_plans up where up.user_id = v_uid;
  end if;
  return jsonb_build_object(
    'tier', v_tier,
    'max_players', private.max_players(v_tier, 'chill'),
    'source', v_row.source,
    'expires_at', v_row.expires_at
  );
end;
$$;

-- The app may ask for a sync at most every 10 seconds per user (each sync calls
-- RevenueCat's API, whose quota is shared by all players).
create table private.store_syncs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_at timestamptz not null default now()
);
alter table private.store_syncs enable row level security;
revoke all on private.store_syncs from public, anon, authenticated;
comment on table private.store_syncs is 'Last store sync asked by the app, per user (throttle).';

create function public.claim_store_sync(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or not exists (select 1 from public.profiles p where p.id = p_user_id) then
    return false;
  end if;
  insert into private.store_syncs as s (user_id, last_at) values (p_user_id, now())
  on conflict (user_id) do update set last_at = now()
    where s.last_at < now() - interval '10 seconds';
  return found;
end;
$$;
comment on function public.claim_store_sync(uuid) is 'Server only (service_role): may this user sync now?';
revoke all on function public.claim_store_sync(uuid) from public, anon, authenticated;
grant execute on function public.claim_store_sync(uuid) to service_role;
