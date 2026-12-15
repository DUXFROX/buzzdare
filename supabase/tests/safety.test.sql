-- =============================================================================
-- Tests for migration 20261215140000_safety.sql: report and block players,
-- report a written dare, moderation of the admin's writing. Rolled back.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create schema tests;

create function tests.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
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

create table tests.vars (name text primary key, value text);
create function tests.put(n text, v text) returns void language sql as $$
  insert into tests.vars values (n, v) on conflict (name) do update set value = excluded.value
$$;
create function tests.get(n text) returns text language sql as $$ select value from tests.vars where name = n $$;

-- Current dare of a player (read as superuser).
create function tests.dare_of(p uuid) returns public.game_challenges language sql as $$
  select * from public.game_challenges
  where player_id = p and status in ('sent', 'opened', 'accepted', 'awaiting_validation')
  order by (status = 'awaiting_validation'), sent_at desc limit 1
$$;
-- The game state as a player sees it.
create function tests.state_as(uid uuid, gid uuid) returns jsonb language plpgsql as $$
declare
  s jsonb;
begin
  perform tests.login(uid);
  s := public.get_game_state(gid);
  reset role;
  return s;
end $$;
create function tests.player(state jsonb, uid uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(state -> 'players') x where x ->> 'user_id' = uid::text
$$;
-- Push messages sent to a player so far (the test database records them in net.requests).
create function tests.pushes_to(token text) returns setof jsonb language sql as $$
  select m from net.requests r, jsonb_array_elements(r.body) m where m ->> 'to' = token
$$;
-- A new running game with the given players (the first one is the admin).
create function tests.new_game(
  p_mode public.game_mode, p_intensity smallint, p_duration public.game_duration,
  p_frequency public.challenge_frequency, p_role public.admin_role, p_players uuid[]
) returns uuid language plpgsql as $$
declare
  gid uuid;
  code text;
begin
  -- Close earlier test games: one active game per player.
  update public.games set status = 'finished', closed_at = now() - interval '1 hour'
  where status in ('lobby', 'running');
  perform tests.login(p_players[1]);
  gid := public.create_game(p_mode, p_intensity, p_duration, p_frequency, p_role);
  reset role;
  code := (select g.code from public.games g where g.id = gid);
  for i in 2..coalesce(array_length(p_players, 1), 1) loop
    perform tests.login(p_players[i]);
    perform public.join_game(code);
    reset role;
  end loop;
  perform tests.login(p_players[1]);
  perform public.start_game(gid);
  reset role;
  return gid;
end $$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant select, insert, update on tests.vars to anon, authenticated;

-- Fixtures: Ana (female, Premium, admin), Ben (male), Cleo (female), Dom (prefers
-- not to say), Eve (not in the games). Ana, Ben, Cleo have phones for pushes.
insert into auth.users (id, email) values
  ('e0000000-0000-4000-8000-000000000001', 'ana@test.dev'),
  ('e0000000-0000-4000-8000-000000000002', 'ben@test.dev'),
  ('e0000000-0000-4000-8000-000000000003', 'cleo@test.dev'),
  ('e0000000-0000-4000-8000-000000000004', 'dom@test.dev'),
  ('e0000000-0000-4000-8000-000000000005', 'eve@test.dev');

do $$
declare
  names text[] := array['Ana', 'Ben', 'Cleo', 'Dom', 'Eve'];
  genders public.gender[] := array['female', 'male', 'female', 'unspecified', 'female']::public.gender[];
  locales text[] := array['en', 'fr', 'en', 'en', 'en'];
begin
  for i in 1..5 loop
    perform tests.login(('e0000000-0000-4000-8000-00000000000' || i)::uuid);
    perform public.complete_onboarding('1990-03-03', true, true, names[i], genders[i], locales[i]);
    if i <= 3 then
      perform public.register_push_token('ExponentPushToken[token' || names[i] || '_0123456789]', 'ios');
    end if;
    reset role;
  end loop;
  insert into private.user_plans (user_id, tier) values ('e0000000-0000-4000-8000-000000000001', 'premium');
end $$;


-- ---------------------------------------------------------------------------
-- 1. Report a player
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  dom uuid := 'e0000000-0000-4000-8000-000000000004';
  eve uuid := 'e0000000-0000-4000-8000-000000000005';
  gid uuid;
begin
  gid := tests.new_game('party', 1::smallint, '1h', '5_10', 'plays', array[ana, ben, cleo, dom]);
  perform tests.login(ben);
  perform public.report_player(gid, cleo, 'harassment', '  Rude messages  ');
  perform public.report_player(gid, cleo, 'other');
  reset role;
  perform tests.check((select count(*) from private.reports where reporter_id = ben and reported_user_id = cleo) = 1,
    'a player is reported once per game (a second report changes nothing)');
  perform tests.check((select note from private.reports where reporter_id = ben) = 'Rude messages', 'the note is kept, trimmed');
  perform tests.login(ben);
  perform tests.expect_error(format('select public.report_player(%L, %L, ''spam'')', gid, ben), 'INVALID_REPORT',
    'nobody reports themselves');
  perform tests.expect_error(format('select public.report_player(%L, %L, ''spam'', %L)', gid, cleo, repeat('x', 301)),
    'INVALID_REPORT', 'note of 300 characters at most');
  reset role;
  perform tests.login(eve);
  perform tests.expect_error(format('select public.report_player(%L, %L, ''spam'')', gid, ben), 'NOT_A_MEMBER',
    'only someone of the game reports its players');
  perform tests.expect_error(format('select public.block_player(%L)', ben), 'NOT_A_MEMBER',
    'only someone who played with a player can block them');
  reset role;
  perform tests.check(not exists (select 1 from information_schema.role_table_grants
                                  where table_schema = 'private' and table_name in ('reports', 'blocks')
                                    and grantee in ('anon', 'authenticated')),
    'the reports and blocks are not readable by the app');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Block: never paired, cannot play together again, unblock
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  dom uuid := 'e0000000-0000-4000-8000-000000000004';
  gid uuid;
  v_id uuid;
  code text;
  ok boolean := true;
  blocks jsonb;
begin
  gid := tests.new_game('sneaky', 1::smallint, '1h', '5_10', 'plays', array[ana, ben, cleo]);
  perform tests.login(ben);
  perform public.block_player(cleo);
  perform public.block_player(cleo);
  reset role;
  perform tests.check(private.is_blocked_pair(cleo, ben), 'blocked, both ways');
  for i in 1..15 loop
    v_id := private.send_challenge(gid, ben);
    ok := ok and (select target_id from public.game_challenges where id = v_id) = ana;
    update public.game_challenges set status = 'cancelled' where id = v_id;
    v_id := private.send_challenge(gid, cleo);
    ok := ok and (select target_id from public.game_challenges where id = v_id) = ana;
    update public.game_challenges set status = 'cancelled' where id = v_id;
  end loop;
  perform tests.check(ok, 'secret missions never pair Ben and Cleo (15 draws each)');

  -- Cleo creates a new game: Ben cannot join it, Dom can.
  update public.games set status = 'finished', closed_at = now() where status in ('lobby', 'running');
  perform tests.login(cleo);
  gid := public.create_game('chill', 1::smallint, '1h', '5_10', 'plays');
  reset role;
  code := (select g.code from public.games g where g.id = gid);
  perform tests.login(ben);
  perform tests.expect_error(format('select public.join_game(%L)', code), 'GAME_NOT_AVAILABLE',
    'a blocked player cannot join a game of the other one');
  reset role;
  perform tests.login(dom);
  perform tests.check(public.join_game(code) ->> 'status' = 'joined', 'the others still join');
  reset role;

  perform tests.login(ben);
  blocks := public.get_my_blocks();
  perform tests.check(jsonb_array_length(blocks) = 1 and blocks -> 0 ->> 'pseudo' = 'Cleo', 'Settings lists the blocked players');
  perform public.unblock_player(cleo);
  perform tests.check(public.get_my_blocks() = '[]'::jsonb, 'unblock');
  perform tests.check(public.join_game(code) ->> 'status' = 'joined', 'unblocked: Ben can join again');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- 3. The admin cannot buzz a player when one blocked the other
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  gid uuid;
begin
  gid := tests.new_game('party', 1::smallint, '1h', '5_10', 'plays_and_sends', array[ana, ben, cleo]);
  perform tests.login(ben);
  perform public.block_player(ana);
  reset role;
  perform tests.login(ana);
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L)', gid, ben), 'PLAYER_NOT_AVAILABLE',
    'the admin cannot buzz a player who blocked them');
  perform tests.check(public.admin_send_challenge(gid, cleo) is not null, 'the others can still be buzzed');
  reset role;
  perform tests.check(tests.dare_of(ben) is null or (tests.dare_of(ben)).sent_by is null,
    'nothing from the admin reached Ben');
  perform tests.login(ben);
  perform public.unblock_player(ana);
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Report a written dare; 3 reports in 30 days: no more writing
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  dom uuid := 'e0000000-0000-4000-8000-000000000004';
  gid uuid;
  d uuid;
  who uuid;
begin
  gid := tests.new_game('chill', 1::smallint, '1h', '5_10', 'controls', array[ana, ben, cleo, dom]);
  perform tests.login(ana);
  d := public.admin_send_challenge(gid, ben, 'Imite un pingouin pendant 20 secondes.');
  reset role;
  perform tests.login(cleo);
  perform tests.expect_error(format('select public.report_written_dare(%L, ''inappropriate'')', d), 'CHALLENGE_NOT_FOUND',
    'only the player who got the dare reports it');
  reset role;
  perform tests.login(ben);
  perform public.report_written_dare(d, 'inappropriate');
  reset role;
  perform tests.check((select status from public.game_challenges where id = d) = 'cancelled',
    'a reported dare that is not finished is cancelled');
  perform tests.check(exists (select 1 from private.reports where challenge_id = d and reported_user_id = ana
                              and dare_text = 'Imite un pingouin pendant 20 secondes.'),
    'the report keeps the text and who wrote it');
  perform tests.login(ana);
  perform tests.check(public.get_my_writing_allowed(), 'one report: the admin still writes');
  reset role;

  foreach who in array array[cleo, dom] loop
    perform tests.login(ana);
    d := public.admin_send_challenge(gid, who, 'Raconte ta pire blague à tout le monde.');
    reset role;
    perform tests.login(who);
    perform public.report_written_dare(d, 'other');
    reset role;
  end loop;
  perform tests.login(ana);
  perform tests.check(not public.get_my_writing_allowed(), '3 different players reported: writing suspended');
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L, %L)', gid, ben, 'Chante une chanson pour nous.'),
    'WRITING_SUSPENDED', 'the admin can no longer write dares');
  perform tests.check(public.admin_send_challenge(gid, ben) is not null, 'surprise dares still work');
  reset role;
  update private.reports set created_at = now() - interval '31 days';
  perform tests.login(ana);
  perform tests.check(public.get_my_writing_allowed(), 'after 30 days the admin writes again');
  reset role;
end $$;

rollback;
