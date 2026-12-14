-- =============================================================================
-- Tests for migration 20261214150000_games_lobby.sql (games, codes, lobby).
-- Run by scripts/test-db.sh after the shim and all migrations, in one
-- transaction that is rolled back at the end.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create schema tests;

create function tests.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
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

-- Shared values between blocks.
create table tests.vars (name text primary key, value text);
create function tests.put(n text, v text) returns void language sql as $$
  insert into tests.vars values (n, v) on conflict (name) do update set value = excluded.value
$$;
create function tests.get(n text) returns text language sql as $$
  select value from tests.vars where name = n
$$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant select, insert, update on tests.vars to anon, authenticated;

-- Fixtures: A..H with a profile, N without one.
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'a@test.dev'),
  ('a0000000-0000-4000-8000-000000000002', 'b@test.dev'),
  ('a0000000-0000-4000-8000-000000000003', 'c@test.dev'),
  ('a0000000-0000-4000-8000-000000000004', 'd@test.dev'),
  ('a0000000-0000-4000-8000-000000000005', 'e@test.dev'),
  ('a0000000-0000-4000-8000-000000000006', 'f@test.dev'),
  ('a0000000-0000-4000-8000-000000000007', 'g@test.dev'),
  ('a0000000-0000-4000-8000-000000000008', 'h@test.dev'),
  ('a0000000-0000-4000-8000-00000000000f', 'n@test.dev');

do $$
declare
  names text[] := array['Alice', 'Bob', 'Chloé', 'Dan', 'Emma', 'Farid', 'Gaby', 'Hugo'];
begin
  for i in 1..8 loop
    perform tests.login(('a0000000-0000-4000-8000-00000000000' || i)::uuid);
    perform public.complete_onboarding('1995-05-05', true, true, names[i],
      (case when i % 2 = 0 then 'male' else 'female' end)::public.gender);
    reset role;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
do $$ begin
  perform tests.login_anon();
  perform tests.expect_error($q$select public.create_game('chill', 1::smallint, '1h', '0_30', 'plays')$q$,
    'permission denied', 'anon cannot create a game');
  perform tests.expect_error($q$select public.join_game('1234')$q$, 'permission denied', 'anon cannot join');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-00000000000f');
  perform tests.expect_error($q$select public.create_game('chill', 1::smallint, '1h', '0_30', 'plays')$q$,
    'PROFILE_REQUIRED', 'no profile (18+ check not done) -> cannot create');
  perform tests.expect_error($q$select public.join_game('1234')$q$, 'PROFILE_REQUIRED', 'no profile -> cannot join');
  perform tests.expect_error('select private.cleanup_games()', 'permission denied', 'players cannot run the cleanup');
  perform tests.expect_error('select private.plan_of(auth.uid())', 'permission denied', 'private helpers are not callable');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Plans are enforced by the server
-- ---------------------------------------------------------------------------
do $$
declare
  plan jsonb;
begin
  perform tests.login('a0000000-0000-4000-8000-000000000001');
  plan := public.get_my_plan();
  perform tests.check(plan ->> 'tier' = 'free' and (plan ->> 'max_players')::int = 4, 'everyone starts on the free plan (4 players)');
  perform tests.expect_error($q$select public.create_game('party', 1::smallint, '1h', '0_30', 'plays')$q$,
    'PLAN_REQUIRED_STANDARD', 'free: Party mode needs Standard');
  perform tests.expect_error($q$select public.create_game('chill', 2::smallint, '1h', '0_30', 'plays')$q$,
    'PLAN_REQUIRED_STANDARD', 'free: intensity 2 needs Standard');
  perform tests.expect_error($q$select public.create_game('chill', 1::smallint, '2h', '0_30', 'plays')$q$,
    'PLAN_REQUIRED_STANDARD', 'free: 2 hours needs Standard');
  perform tests.expect_error($q$select public.create_game('chill', 1::smallint, '1h', 'admin', 'plays')$q$,
    'PLAN_REQUIRED_PREMIUM', 'free: "admin decides" frequency needs Premium');
  perform tests.expect_error($q$select public.create_game('chill', 1::smallint, '1h', '0_30', 'controls')$q$,
    'PLAN_REQUIRED_PREMIUM', 'free: "admin controls everything" needs Premium');
  perform tests.expect_error($q$select public.create_game('extreme', 1::smallint, '1h', '0_30', 'plays')$q$,
    'PLAN_REQUIRED_PREMIUM', 'free: Extreme needs Premium');
  perform tests.expect_error($q$select public.create_game('chill', 4::smallint, '1h', '0_30', 'plays')$q$,
    'INVALID_GAME_OPTIONS', 'intensity must be 1-3');
  perform tests.expect_error($q$select public.create_game('couple', 1::smallint, '1h', '0_30', 'controls')$q$,
    'INVALID_GAME_OPTIONS', 'Couple: the admin must play');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Create a game
-- ---------------------------------------------------------------------------
do $$
declare
  gid uuid;
  g public.games;
begin
  perform tests.login('a0000000-0000-4000-8000-000000000001');
  gid := public.create_game('chill', 1::smallint, '1h', '0_30', 'plays');
  perform tests.put('g1', gid::text);
  perform tests.expect_error($q$select public.create_game('chill', 1::smallint, '1h', '0_30', 'plays')$q$,
    'ALREADY_IN_GAME', 'one active game at a time');
  reset role;

  select * into g from public.games where id = gid;
  perform tests.put('g1_code', g.code);
  perform tests.check(g.code ~ '^[0-9]{4}$', 'the join code has 4 digits');
  perform tests.check(g.status = 'lobby' and g.max_players = 4, 'new free game: lobby, 4 players max');
  perform tests.check(exists (select 1 from public.game_players
    where game_id = gid and user_id = 'a0000000-0000-4000-8000-000000000001' and is_admin and is_playing),
    'the creator is in the game as playing admin');
  perform tests.check(exists (select 1 from realtime.messages where topic = 'game:' || gid),
    'a lobby message was broadcast on the game topic');
end $$;

-- ---------------------------------------------------------------------------
-- Join with the code
-- ---------------------------------------------------------------------------
do $$
declare
  gid  uuid := tests.get('g1')::uuid;
  code text := tests.get('g1_code');
  wrong text := lpad(((code::int + 1) % 10000)::text, 4, '0');
  res  jsonb;
  lobby jsonb;
begin
  perform tests.login('a0000000-0000-4000-8000-000000000002');
  res := public.join_game(wrong);
  perform tests.check(res ->> 'status' = 'not_found', 'wrong code -> not_found');
  res := public.join_game('ab12');
  perform tests.check(res ->> 'status' = 'not_found', 'malformed code -> not_found');
  res := public.join_game(' ' || code || ' ');
  perform tests.check(res ->> 'status' = 'joined' and (res ->> 'game_id')::uuid = gid, 'right code (spaces trimmed) -> joined');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'already_member', 'joining twice -> already_member');

  lobby := public.get_lobby(gid);
  perform tests.check(jsonb_array_length(lobby -> 'players') = 2, 'lobby lists 2 players');
  perform tests.check(lobby -> 'players' -> 0 ->> 'pseudo' = 'Alice' and (lobby -> 'players' -> 0 ->> 'is_admin')::boolean,
    'lobby: admin first, with pseudo');
  perform tests.check(not (lobby -> 'players' -> 0 ? 'gender'), 'lobby never shows the gender');
  perform tests.check(lobby -> 'game' ->> 'code' = code, 'lobby shows the code to players');

  -- Co-players see each other's profile (pseudo + photo) but not the private part.
  perform tests.check((select count(*) from public.profiles) = 2, 'B sees own profile and the admin''s');
  perform tests.check((select count(*) from public.profile_private) = 1, 'B sees only own private profile (gender)');
  perform tests.check((select count(*) from public.games) = 1 and (select count(*) from public.game_players) = 2,
    'B reads the game and its players');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000003');
  perform tests.check((select count(*) from public.profiles) = 1, 'C (not in the game) sees only own profile');
  perform tests.check((select count(*) from public.games) = 0 and (select count(*) from public.game_players) = 0,
    'C cannot read the game');
  perform tests.expect_error(format('select public.get_lobby(%L)', gid), 'NOT_A_MEMBER', 'C cannot open the lobby');
  perform tests.expect_error($q$insert into public.game_players (game_id, user_id) values ('00000000-0000-4000-8000-000000000000', auth.uid())$q$,
    'permission denied', 'no direct writes to game_players');
  perform tests.expect_error($q$update public.games set status = 'running'$q$, 'permission denied', 'no direct writes to games');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'joined', 'C joins');
  reset role;

  perform tests.check((select count(*) from private.join_attempts
    where user_id = 'a0000000-0000-4000-8000-000000000002' and not succeeded) = 2, 'failed attempts are recorded');
end $$;

-- Photos of co-players are readable (storage policy uses can_see_profile).
do $$
declare
  gid uuid := tests.get('g1')::uuid;
begin
  insert into storage.objects (bucket_id, name, owner)
  values ('avatars', 'a0000000-0000-4000-8000-000000000001/pic.jpg', 'a0000000-0000-4000-8000-000000000001');
  update public.profiles set avatar_path = 'a0000000-0000-4000-8000-000000000001/pic.jpg'
  where id = 'a0000000-0000-4000-8000-000000000001';

  perform tests.login('a0000000-0000-4000-8000-000000000002');
  perform tests.check(exists (select 1 from storage.objects where name = 'a0000000-0000-4000-8000-000000000001/pic.jpg'),
    'a player can load the admin''s photo');
  reset role;
  perform tests.login('a0000000-0000-4000-8000-000000000005');
  perform tests.check(not exists (select 1 from storage.objects where name = 'a0000000-0000-4000-8000-000000000001/pic.jpg'),
    'someone outside the game cannot');
  reset role;
end $$;

-- Realtime: only players may receive the game's messages.
do $$
declare
  gid uuid := tests.get('g1')::uuid;
begin
  perform tests.login('a0000000-0000-4000-8000-000000000002');
  perform set_config('realtime.topic', 'game:' || gid, true);
  perform tests.check((select count(*) from realtime.messages where topic = 'game:' || gid) > 0,
    'a player can receive the lobby messages');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000005');
  perform set_config('realtime.topic', 'game:' || gid, true);
  perform tests.check((select count(*) from realtime.messages) = 0, 'an outsider receives nothing');
  perform set_config('realtime.topic', 'game:not-a-uuid', true);
  perform tests.check((select count(*) from realtime.messages) = 0, 'malformed topic: nothing, no error');
  perform set_config('realtime.topic', '', true);
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Capacity, guessing limit, start
-- ---------------------------------------------------------------------------
do $$
declare
  gid  uuid := tests.get('g1')::uuid;
  code text := tests.get('g1_code');
  wrong text := lpad(((code::int + 7) % 10000)::text, 4, '0');
  res  jsonb;
begin
  perform tests.login('a0000000-0000-4000-8000-000000000004');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'joined', 'D joins (4th participant)');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000005');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'full' and (res ->> 'max_players')::int = 4, 'E: the free game is full at 4');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000006');
  for i in 1..10 loop
    res := public.join_game(wrong);
  end loop;
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'too_many_attempts' and (res ->> 'retry_after_seconds')::int between 1 and 900,
    'after 10 wrong codes: paused, even with the right code');
  reset role;
  update private.join_attempts set attempted_at = now() - interval '16 minutes'
  where user_id = 'a0000000-0000-4000-8000-000000000006';
  perform tests.login('a0000000-0000-4000-8000-000000000006');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'full', 'after 15 minutes the player may try again');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000002');
  perform tests.expect_error(format('select public.start_game(%L)', gid), 'NOT_GAME_ADMIN', 'only the admin starts');
  perform tests.expect_error(format('select public.cancel_game(%L)', gid), 'NOT_GAME_ADMIN', 'only the admin cancels');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000001');
  perform tests.put('ends', public.start_game(gid)::text);
  perform tests.check(tests.get('ends')::timestamptz between now() + interval '59 minutes' and now() + interval '61 minutes',
    'start: the game ends in 1 hour');
  perform tests.expect_error(format('select public.start_game(%L)', gid), 'GAME_NOT_IN_LOBBY', 'cannot start twice');
  reset role;
  perform tests.check((select status from public.games where id = gid) = 'running', 'the game is running');

  perform tests.login('a0000000-0000-4000-8000-000000000007');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'started', 'too late to join a running game');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Leave, end, active game, code reuse
-- ---------------------------------------------------------------------------
do $$
declare
  gid uuid := tests.get('g1')::uuid;
  code text := tests.get('g1_code');
  active jsonb;
begin
  perform tests.login('a0000000-0000-4000-8000-000000000003');
  active := public.get_my_active_game();
  perform tests.check((active ->> 'game_id')::uuid = gid and active ->> 'status' = 'running'
    and not (active ->> 'is_admin')::boolean, 'C finds the game to come back to');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000004');
  perform tests.check(public.leave_game(gid) = 'left', 'D leaves');
  perform tests.check(public.get_my_active_game() is null, 'D has no active game any more');
  perform tests.expect_error(format('select public.leave_game(%L)', gid), 'NOT_A_MEMBER', 'leaving twice fails');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000001');
  perform tests.expect_error(format('select public.leave_game(%L)', gid), 'ADMIN_MUST_CANCEL', 'the admin cancels instead of leaving');
  perform tests.check(public.cancel_game(gid) = 'finished', 'admin ends the running game');
  perform tests.check(public.cancel_game(gid) = 'finished', 'ending twice is harmless');
  reset role;
  perform tests.check((select closed_at is not null from public.games where id = gid), 'closing time recorded');

  -- B still sees Alice's profile: finished games stay visible (results).
  perform tests.login('a0000000-0000-4000-8000-000000000002');
  perform tests.check((select count(*) from public.profiles where id = 'a0000000-0000-4000-8000-000000000001') = 1,
    'co-players of a finished game still see each other');
  reset role;

  -- The code is free again once the game is over.
  insert into public.games (code, admin_id, mode, intensity, duration, frequency, admin_role, max_players)
  values (code, 'a0000000-0000-4000-8000-000000000008', 'chill', 1, '1h', '0_30', 'plays', 4);
  perform tests.check(true, 'a finished game''s code can be reused');
  delete from public.games where admin_id = 'a0000000-0000-4000-8000-000000000008';
  perform tests.expect_error(format($q$insert into public.games (code, admin_id, mode, intensity, duration, frequency, admin_role, max_players)
    values (%L, 'a0000000-0000-4000-8000-000000000008', 'chill', 1, '1h', '0_30', 'plays', 4),
           (%L, 'a0000000-0000-4000-8000-000000000007', 'chill', 1, '1h', '0_30', 'plays', 4)$q$, '4321', '4321'),
    'games_active_code', 'two active games cannot share a code');
end $$;

-- ---------------------------------------------------------------------------
-- Admin removes a player; minimum players
-- ---------------------------------------------------------------------------
do $$
declare
  gid uuid;
  code text;
  res jsonb;
begin
  perform tests.login('a0000000-0000-4000-8000-000000000001');
  gid := public.create_game('chill', 1::smallint, '1h', '5_10', 'plays_and_sends');
  perform tests.put('g2', gid::text);
  perform tests.expect_error(format('select public.start_game(%L)', gid), 'NOT_ENOUGH_PLAYERS', 'cannot start alone');
  reset role;
  code := (select g.code from public.games g where g.id = gid);

  perform tests.login('a0000000-0000-4000-8000-000000000002');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'joined', 'B joins the second game');
  perform tests.expect_error(format('select public.remove_player(%L, %L)', gid, 'a0000000-0000-4000-8000-000000000001'),
    'NOT_GAME_ADMIN', 'a player cannot remove anyone');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000001');
  perform tests.expect_error(format('select public.remove_player(%L, %L)', gid, 'a0000000-0000-4000-8000-000000000001'),
    'CANNOT_REMOVE_SELF', 'the admin cannot remove themselves');
  perform tests.check(public.remove_player(gid, 'a0000000-0000-4000-8000-000000000002') = 'removed', 'admin removes B');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000002');
  perform tests.expect_error(format('select public.get_lobby(%L)', gid), 'REMOVED_FROM_GAME', 'B is told they were removed');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'removed', 'B cannot come back into that game');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- A plan granted by hand (testers, until RevenueCat in milestone 4)
-- ---------------------------------------------------------------------------
do $$
declare
  gid uuid;
  code text;
  res jsonb;
begin
  insert into private.user_plans (user_id, tier) values ('a0000000-0000-4000-8000-000000000001', 'premium');
  insert into private.user_plans (user_id, tier, expires_at)
  values ('a0000000-0000-4000-8000-000000000007', 'standard', now() - interval '1 day');

  perform tests.login('a0000000-0000-4000-8000-000000000007');
  perform tests.expect_error($q$select public.create_game('party', 1::smallint, '1h', '0_30', 'plays')$q$,
    'PLAN_REQUIRED_STANDARD', 'an expired plan counts as free');
  reset role;

  perform tests.login('a0000000-0000-4000-8000-000000000001');
  perform tests.check(public.get_my_plan() ->> 'tier' = 'premium', 'premium is reported to the app');
  perform public.cancel_game(tests.get('g2')::uuid);
  gid := public.create_game('couple', 3::smallint, 'weekend', 'admin', 'plays');
  reset role;
  code := (select g.code from public.games g where g.id = gid);
  perform tests.check((select max_players from public.games where id = gid) = 2, 'Couple: 2 players max');

  perform tests.login('a0000000-0000-4000-8000-000000000003');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'joined', 'C joins the couple game');
  reset role;
  perform tests.login('a0000000-0000-4000-8000-000000000005');
  res := public.join_game(code);
  perform tests.check(res ->> 'status' = 'full', 'a third person cannot join a couple game');
  reset role;

  -- The plan is checked again at start.
  update private.user_plans set expires_at = now() - interval '1 minute'
  where user_id = 'a0000000-0000-4000-8000-000000000001';
  perform tests.login('a0000000-0000-4000-8000-000000000001');
  perform tests.expect_error(format('select public.start_game(%L)', gid), 'PLAN_REQUIRED_PREMIUM', 'plan ended -> cannot start');
  reset role;
  update private.user_plans set expires_at = null where user_id = 'a0000000-0000-4000-8000-000000000001';
  perform tests.login('a0000000-0000-4000-8000-000000000001');
  perform tests.put('ends', public.start_game(gid)::text);
  perform tests.check(tests.get('ends')::timestamptz between now() + interval '47 hours' and now() + interval '49 hours',
    'weekend game lasts 48 hours');
  reset role;
  perform tests.put('g3', gid::text);
end $$;

-- ---------------------------------------------------------------------------
-- Hourly cleanup and account deletion
-- ---------------------------------------------------------------------------
do $$
declare
  stale uuid;
  old uuid;
begin
  insert into public.games (code, admin_id, mode, intensity, duration, frequency, admin_role, max_players, created_at)
  values ('0001', 'a0000000-0000-4000-8000-000000000008', 'chill', 1, '1h', '0_30', 'plays', 4, now() - interval '13 hours')
  returning id into stale;
  insert into public.games (code, admin_id, mode, intensity, duration, frequency, admin_role, max_players, status, closed_at)
  values ('0002', 'a0000000-0000-4000-8000-000000000007', 'chill', 1, '1h', '0_30', 'plays', 4, 'finished', now() - interval '31 days')
  returning id into old;
  update public.games set ends_at = now() - interval '1 minute' where id = tests.get('g3')::uuid;
  insert into private.join_attempts (user_id, attempted_at, succeeded)
  values ('a0000000-0000-4000-8000-000000000005', now() - interval '2 days', false);

  perform private.cleanup_games();
  perform tests.check((select status from public.games where id = stale) = 'cancelled', 'lobby idle for 12 h is cancelled');
  perform tests.check((select status from public.games where id = tests.get('g3')::uuid) = 'finished', 'running game past its end is finished');
  perform tests.check(not exists (select 1 from public.games where id = old), 'games closed for 30 days are deleted');
  perform tests.check(not exists (select 1 from private.join_attempts where attempted_at < now() - interval '1 day'),
    'old join attempts are deleted');

  -- Deleting the admin's account deletes the game and its players.
  delete from auth.users where id = 'a0000000-0000-4000-8000-000000000001';
  perform tests.check(not exists (select 1 from public.games where admin_id = 'a0000000-0000-4000-8000-000000000001'),
    'account deletion removes the admin''s games');
  perform tests.check(not exists (select 1 from public.game_players where user_id = 'a0000000-0000-4000-8000-000000000001'),
    'and their seats');
end $$;

\echo 'ALL LOBBY TESTS PASSED'
rollback;
