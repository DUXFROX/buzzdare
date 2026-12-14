-- =============================================================================
-- Tests for migration 20261214171500_subscriptions.sql (plans written by the
-- store sync). One transaction, rolled back.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create schema tests;

create function tests.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

create function tests.as_server() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;

create function tests.expect_error(stmt text, expected text, label text) returns void
language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if position(expected in sqlerrm) = 0 then
      raise exception 'FAIL [%]: expected error containing "%", got "%"', label, expected, sqlerrm;
    end if;
    raise notice 'ok   [%]', label;
    return;
  end;
  raise exception 'FAIL [%]: expected an error containing "%", but the statement succeeded', label, expected;
end $$;

create function tests.check(condition boolean, label text) returns void
language plpgsql as $$
begin
  if condition is not true then
    raise exception 'FAIL [%]', label;
  end if;
  raise notice 'ok   [%]', label;
end $$;

grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- Fixtures: Ana and Ben have profiles; Zoe has an account but no profile.
insert into auth.users (id, email) values
  ('c0000000-0000-4000-8000-000000000001', 'ana@test.dev'),
  ('c0000000-0000-4000-8000-000000000002', 'ben@test.dev'),
  ('c0000000-0000-4000-8000-000000000003', 'zoe@test.dev');

do $$
begin
  perform tests.login('c0000000-0000-4000-8000-000000000001');
  perform public.complete_onboarding('1990-03-03', true, true, 'Ana', 'female', 'en');
  reset role;
  perform tests.login('c0000000-0000-4000-8000-000000000002');
  perform public.complete_onboarding('1991-04-04', true, true, 'Ben', 'male', 'fr');
  reset role;
end $$;

do $$
declare
  ana uuid := 'c0000000-0000-4000-8000-000000000001';
  ben uuid := 'c0000000-0000-4000-8000-000000000002';
  zoe uuid := 'c0000000-0000-4000-8000-000000000003';
  st jsonb;
begin
  -- Only the server key may write plans.
  perform tests.login(ana);
  perform tests.expect_error(format($q$select public.apply_store_plan(%L, 'premium', now() + interval '1 month')$q$, ana),
    'permission denied', 'a player cannot give themselves a plan');
  st := public.get_my_plan();
  perform tests.check(st ->> 'tier' = 'free' and st -> 'source' = 'null'::jsonb and st -> 'expires_at' = 'null'::jsonb,
    'free plan: no source, no end date');
  perform tests.expect_error($q$select public.create_game('party', 1::smallint, '1h', '0_30', 'plays')$q$,
    'PLAN_REQUIRED_STANDARD', 'free plan: Party is refused by the server');
  reset role;
  perform set_config('role', 'anon', true);
  perform tests.expect_error(format($q$select public.apply_store_plan(%L, 'premium', null)$q$, ana),
    'permission denied', 'anonymous callers cannot write plans');
  reset role;

  -- The store sync gives Ana Standard, then Premium.
  perform tests.as_server();
  perform tests.check(public.apply_store_plan(ana, 'standard', now() + interval '3 days') = 'standard', 'store: Standard (trial)');
  reset role;
  perform tests.login(ana);
  st := public.get_my_plan();
  perform tests.check(st ->> 'tier' = 'standard' and st ->> 'source' = 'revenuecat' and st ->> 'expires_at' is not null
                      and (st ->> 'max_players')::int = 10, 'Ana sees Standard from the store, 10 players');
  perform tests.check(public.create_game('party', 2::smallint, '2h', '0_30', 'plays') is not null, 'Standard: Party game created');
  reset role;
  perform tests.as_server();
  perform tests.check(public.apply_store_plan(ana, 'premium', now() + interval '1 month') = 'premium', 'store: upgrade to Premium');
  perform tests.check(public.apply_store_plan(ana, 'premium', now() + interval '1 month') = 'premium', 'same sync twice: no change');
  reset role;
  perform tests.check((select count(*) from private.user_plans where user_id = ana) = 1
                      and private.plan_of(ana) = 'premium', 'one row per user, Premium active');

  -- Expired or cancelled at the store -> free again.
  perform tests.as_server();
  perform tests.check(public.apply_store_plan(ana, 'premium', now() - interval '1 minute') = 'free', 'an end date in the past means free');
  reset role;
  perform tests.check(private.plan_of(ana) = 'free' and not exists (select 1 from private.user_plans where user_id = ana),
    'expired: the plan row is gone');
  perform tests.as_server();
  perform public.apply_store_plan(ana, 'standard', null);
  perform tests.check(public.apply_store_plan(ana, 'free', null) = 'free', 'store says free: back to free');
  reset role;
  perform tests.check(private.plan_of(ana) = 'free', 'Ana is free again');

  -- Renewal margin (migration 20261214233718): a store plan stays active 10 minutes after its end.
  perform tests.as_server();
  perform public.apply_store_plan(ana, 'premium', now() + interval '1 minute');
  reset role;
  update private.user_plans set expires_at = now() - interval '5 minutes' where user_id = ana;
  perform tests.check(private.plan_of(ana) = 'premium', 'store plan 5 min after its end: still active (renewal margin)');
  perform tests.as_server();
  perform tests.check(public.apply_store_plan(ana, 'free', null) = 'free', 'store says nothing active during the margin');
  reset role;
  perform tests.check(private.plan_of(ana) = 'premium' and exists (select 1 from private.user_plans where user_id = ana),
    'during the margin the plan is kept (it may be renewing)');
  update private.user_plans set expires_at = now() - interval '11 minutes' where user_id = ana;
  perform tests.check(private.plan_of(ana) = 'free', 'after the margin: free');
  perform tests.as_server();
  perform public.apply_store_plan(ana, 'free', null);
  reset role;
  perform tests.check(not exists (select 1 from private.user_plans where user_id = ana), 'after the margin the row is cleaned up');
  -- Refund: revoked before its end date -> free at once.
  perform tests.as_server();
  perform public.apply_store_plan(ana, 'premium', now() + interval '20 days');
  perform tests.check(public.apply_store_plan(ana, 'free', null) = 'free', 'store revokes the plan (refund)');
  reset role;
  perform tests.check(private.plan_of(ana) = 'free', 'refunded: free immediately, no margin');

  -- A tester's manual plan is never touched by the store.
  insert into private.user_plans (user_id, tier, source) values (ben, 'premium', 'manual');
  perform tests.as_server();
  perform tests.check(public.apply_store_plan(ben, 'free', null) = 'manual_kept', 'manual plan kept (store says free)');
  perform tests.check(public.apply_store_plan(ben, 'standard', now() + interval '1 month') = 'manual_kept', 'manual plan kept (store says Standard)');
  reset role;
  perform tests.check((select tier = 'premium' and source = 'manual' from private.user_plans where user_id = ben),
    'Ben still has his manual Premium');
  update private.user_plans set expires_at = now() - interval '1 minute' where user_id = ben;
  perform tests.check(private.plan_of(ben) = 'free', 'a manual plan has no margin: free right after its end');
  update private.user_plans set expires_at = null where user_id = ben;

  -- Ids that are not (or no longer) players.
  perform tests.as_server();
  perform tests.check(public.apply_store_plan(zoe, 'premium', null) = 'unknown_user', 'account without profile: ignored');
  perform tests.check(public.apply_store_plan('c0000000-0000-4000-8000-0000000000ff', 'premium', null) = 'unknown_user',
    'unknown id: ignored');
  perform tests.expect_error(format($q$select public.apply_store_plan(%L, null, null)$q$, ana), 'INVALID_INPUT', 'missing plan refused');
  reset role;
  perform tests.check(not exists (select 1 from private.user_plans where user_id = zoe), 'nothing written for unknown ids');

  -- Sync throttle (app-triggered syncs): once every 10 seconds per user.
  perform tests.login(ana);
  perform tests.expect_error(format('select public.claim_store_sync(%L)', ana), 'permission denied', 'players cannot use the throttle directly');
  reset role;
  perform tests.as_server();
  perform tests.check(public.claim_store_sync(ana), 'first sync allowed');
  perform tests.check(not public.claim_store_sync(ana), 'a second sync right away is refused');
  perform tests.check(public.claim_store_sync(ben), 'another user is not affected');
  perform tests.check(not public.claim_store_sync(zoe) and not public.claim_store_sync(null), 'no profile, no sync');
  reset role;
  update private.store_syncs set last_at = now() - interval '11 seconds' where user_id = ana;
  perform tests.as_server();
  perform tests.check(public.claim_store_sync(ana), '10 seconds later: allowed again');
  reset role;
end $$;

\echo 'ALL SUBSCRIPTION TESTS PASSED'
rollback;
