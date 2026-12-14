-- =============================================================================
-- Buzzdare — Milestone 4 fix (first purchase test, 15 Dec 2026).
-- A plan bought in a store stays active for 10 more minutes after its end date.
-- RevenueCat can report a renewal a little after the previous period ended
-- (seen with the Test Store, whose "month" lasts 5 minutes): without a margin,
-- the plan dropped to free for about a minute at each renewal.
-- Plans given by hand ('manual') keep their exact end date.
-- =============================================================================

create function private.store_grace()
returns interval language sql immutable set search_path = '' as $$ select interval '10 minutes' $$;

create or replace function private.plan_of(uid uuid)
returns public.plan_tier
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.tier from private.user_plans p
     where p.user_id = uid
       and (p.expires_at is null
            or p.expires_at > now() - case when p.source = 'revenuecat' then private.store_grace() else interval '0' end)),
    'free'::public.plan_tier
  )
$$;

-- When the store says "no plan":
--   - a plan that has not reached its end date was revoked (refund…): removed now;
--   - a plan that just reached its end date may be renewing: it is kept and the
--     grace margin above decides; it is removed once the margin is over.
create or replace function public.apply_store_plan(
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
    delete from private.user_plans
    where user_id = p_user_id and source = 'revenuecat'
      and (expires_at is null or expires_at > now() or expires_at <= now() - private.store_grace());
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

revoke all on function private.store_grace() from public, anon, authenticated;
