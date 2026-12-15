-- =============================================================================
-- Tests for migration 20261214153633_games_core_loop.sql (dares, clock, scores).
-- One transaction, rolled back. now() does not move inside it, so "time passing"
-- is simulated by moving deadlines into the past.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create schema tests;

create function tests.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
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
-- Score of a player as shown to someone in the game.
create function tests.score(state jsonb, p uuid) returns numeric language sql as $$
  select (x ->> 'score')::numeric from jsonb_array_elements(state -> 'players') x where x ->> 'user_id' = p::text
$$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant select, insert, update on tests.vars to anon, authenticated;

-- Fixtures: Ana (female, admin), Ben (male), Cleo (female), Dom (prefers not to say), Eve (outsider).
insert into auth.users (id, email) values
  ('b0000000-0000-4000-8000-000000000001', 'ana@test.dev'),
  ('b0000000-0000-4000-8000-000000000002', 'ben@test.dev'),
  ('b0000000-0000-4000-8000-000000000003', 'cleo@test.dev'),
  ('b0000000-0000-4000-8000-000000000004', 'dom@test.dev'),
  ('b0000000-0000-4000-8000-000000000005', 'eve@test.dev');

do $$
declare
  names text[] := array['Ana', 'Ben', 'Cleo', 'Dom', 'Eve'];
  genders public.gender[] := array['female', 'male', 'female', 'unspecified', 'female']::public.gender[];
begin
  for i in 1..5 loop
    perform tests.login(('b0000000-0000-4000-8000-00000000000' || i)::uuid);
    perform public.complete_onboarding('1990-03-03', true, true, names[i], genders[i], case when i = 2 then 'fr' else 'en' end);
    reset role;
  end loop;
  -- Ana has the Standard plan (intensity 3).
  insert into private.user_plans (user_id, tier) values ('b0000000-0000-4000-8000-000000000001', 'standard');
end $$;

-- A running game with the four of them.
do $$
declare
  gid uuid;
  code text;
begin
  perform tests.login('b0000000-0000-4000-8000-000000000001');
  gid := public.create_game('chill', 3::smallint, '1h', '5_10', 'plays');
  reset role;
  code := (select g.code from public.games g where g.id = gid);
  for i in 2..4 loop
    perform tests.login(('b0000000-0000-4000-8000-00000000000' || i)::uuid);
    perform public.join_game(code);
    reset role;
  end loop;
  perform tests.login('b0000000-0000-4000-8000-000000000001');
  perform public.start_game(gid);
  reset role;
  perform tests.put('g', gid::text);
end $$;

-- ---------------------------------------------------------------------------
-- The catalog stays private; the clock schedules everyone
-- ---------------------------------------------------------------------------
do $$
declare
  gid uuid := tests.get('g')::uuid;
begin
  perform tests.check((select count(*) from public.challenges where mode = 'chill' and active) >= 15, 'Chill dares are there');

  perform tests.login('b0000000-0000-4000-8000-000000000002');
  perform tests.expect_error('select count(*) from public.challenges', 'permission denied', 'players cannot read the dare catalog');
  perform tests.expect_error('select count(*) from public.game_challenges', 'permission denied', 'players cannot read dares directly');
  perform tests.expect_error('select private.game_tick()', 'permission denied', 'players cannot run the clock');
  perform tests.expect_error($q$select public.register_push_token('not-a-token', 'ios')$q$, 'INVALID_PUSH_TOKEN', 'bad push token refused');
  perform public.register_push_token('ExponentPushToken[benToken_0123456789]', 'ios');
  reset role;
  perform tests.login_anon();
  perform tests.expect_error(format('select public.get_game_state(%L)', gid), 'permission denied', 'anon cannot read a game');
  reset role;

  perform private.game_tick();
  perform tests.check((select count(*) from public.game_players where game_id = gid and next_challenge_at is not null) = 4,
    'first tick: every player has a time for their first dare');
  perform tests.check((select bool_and(next_challenge_at between now() + interval '5 minutes' and now() + interval '10 minutes')
                       from public.game_players where game_id = gid), 'first dare within 5-10 minutes (game frequency)');
  perform tests.check(not exists (select 1 from public.game_challenges where game_id = gid), 'no dare before its time');
end $$;

-- ---------------------------------------------------------------------------
-- A dare alone: sent -> generic push -> opened -> accepted -> success
-- ---------------------------------------------------------------------------
do $$
declare
  gid uuid := tests.get('g')::uuid;
  ben uuid := 'b0000000-0000-4000-8000-000000000002';
  d public.game_challenges;
  st jsonb;
  push jsonb;
  dare_text text;
begin
  update public.challenges set active = (type = 'self');           -- only dares alone for now
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id = ben;
  perform private.game_tick();
  d := tests.dare_of(ben);
  perform tests.check(d.status = 'sent' and d.target_id is null, 'Ben received a dare');
  perform tests.check(d.open_deadline = now() + interval '10 minutes', 'alone: 10 minutes to open it');
  perform tests.check((select next_challenge_at > now() + interval '4 minutes' from public.game_players where user_id = ben),
    'Ben''s next dare is planned a full cycle later');

  select r.body into push from net.requests r order by r.id desc limit 1;
  select text_en || '|' || text_fr into dare_text from public.challenges where id = d.challenge_id;
  perform tests.check(push -> 0 ->> 'to' = 'ExponentPushToken[benToken_0123456789]', 'push sent to Ben''s phone');
  perform tests.check(push -> 0 ->> 'title' = 'Ça buzze pour toi ! ⚡', 'push in Ben''s language, generic title');
  perform tests.check(position(split_part(dare_text, '|', 1) in push::text) = 0
                      and position(split_part(dare_text, '|', 2) in push::text) = 0, 'the push never contains the dare');
  perform tests.check(push -> 0 -> 'data' ->> 'game_id' = gid::text, 'the push opens the game');
  perform tests.check((select push_sent from public.game_challenges where id = d.id), 'the dare is marked as notified');
  perform private.send_pushes();
  perform tests.check((select count(*) from net.requests) = 1, 'no second push for the same dare');

  perform tests.login(ben);
  st := public.get_game_state(gid);
  perform tests.check(st -> 'my_challenge' ->> 'status' = 'sent' and (st -> 'my_challenge' ->> 'text') is null,
    'before opening: no text on the phone');
  perform tests.check(public.open_challenge(d.id) = 'opened', 'Ben opens it');
  perform tests.check(public.open_challenge(d.id) = 'opened', 'opening twice is harmless');
  st := public.get_game_state(gid);
  perform tests.check(length(st -> 'my_challenge' ->> 'text') > 5, 'opened: the text is shown (in French for Ben)');
  perform tests.check((st -> 'my_challenge' ->> 'text') = split_part(dare_text, '|', 2),
    'French text for a French player');
  perform tests.check((st -> 'my_challenge' ->> 'answer_deadline')::timestamptz = now() + interval '60 seconds',
    '60 seconds to accept or decline, from opening');
  perform tests.check(public.answer_challenge(d.id, true) = 'accepted', 'accepted in time');
  perform tests.expect_error(format('select public.use_joker(%L)', d.id), 'CHALLENGE_NOT_AVAILABLE', 'no joker after accepting');
  perform tests.check(public.report_challenge(d.id, true) = 'success', 'done alone: success');
  st := public.get_game_state(gid);
  perform tests.check(tests.score(st, ben) = 1, 'success = 1 point');
  perform tests.check(st -> 'my_challenge' = 'null'::jsonb, 'nothing pending after a success');
  reset role;

  -- Others never see Ben's dare text.
  perform tests.login('b0000000-0000-4000-8000-000000000003');
  st := public.get_game_state(gid);
  perform tests.check(position(split_part(dare_text, '|', 2) in st::text) = 0
                      and position(split_part(dare_text, '|', 1) in st::text) = 0,
    'other players never receive someone else''s dare');
  perform tests.check(tests.score(st, ben) = 1, 'everyone sees the scores');
  perform tests.expect_error(format('select public.open_challenge(%L)', d.id), 'CHALLENGE_NOT_FOUND', 'cannot touch someone else''s dare');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Decline, fail, timeout, joker
-- ---------------------------------------------------------------------------
do $$
declare
  ben uuid := 'b0000000-0000-4000-8000-000000000002';
  cleo uuid := 'b0000000-0000-4000-8000-000000000003';
  d public.game_challenges;
  d2 uuid;
begin
  -- Cleo: failed = 0.5
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id in (cleo);
  perform private.game_tick();
  d := tests.dare_of(cleo);
  perform tests.login(cleo);
  perform public.open_challenge(d.id);
  perform public.answer_challenge(d.id, true);
  perform tests.check(public.report_challenge(d.id, false) = 'failed', 'not done: failed');
  perform tests.check(tests.score(public.get_game_state(tests.get('g')::uuid), cleo) = 0.5, 'failed = 0.5 point');
  reset role;

  -- Ben: declined = 0 (score stays 1)
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id = ben;
  perform private.game_tick();
  d := tests.dare_of(ben);
  perform tests.login(ben);
  perform public.open_challenge(d.id);
  perform tests.check(public.answer_challenge(d.id, false) = 'declined', 'declined');
  perform tests.check(tests.score(public.get_game_state(tests.get('g')::uuid), ben) = 1, 'declined = 0 point');
  reset role;

  -- Ben: no answer within 60 s -> declined by the clock
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id = ben;
  perform private.game_tick();
  d := tests.dare_of(ben);
  perform tests.login(ben);
  perform public.open_challenge(d.id);
  reset role;
  update public.game_challenges set answer_deadline = now() - interval '10 seconds' where id = d.id;
  perform tests.login(ben);
  perform tests.check(public.answer_challenge(d.id, true) = 'declined', 'too late to accept: declined');
  reset role;
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id = ben;
  perform private.game_tick();
  d := tests.dare_of(ben);
  perform tests.login(ben);
  perform public.open_challenge(d.id);
  reset role;
  update public.game_challenges set answer_deadline = now() - interval '10 seconds' where id = d.id;
  perform private.game_tick();
  perform tests.check((select status from public.game_challenges where id = d.id) = 'declined', 'the clock declines an unanswered dare');

  -- Joker: once per game, the new dare is revealed at once
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id = ben;
  perform private.game_tick();
  d := tests.dare_of(ben);
  perform tests.login(ben);
  perform tests.expect_error(format('select public.use_joker(%L)', d.id), 'CHALLENGE_NOT_AVAILABLE', 'joker only on an opened dare');
  perform public.open_challenge(d.id);
  d2 := public.use_joker(d.id);
  reset role;
  perform tests.check((select status from public.game_challenges where id = d.id) = 'swapped', 'joker: old dare swapped (0 point)');
  perform tests.check((select status = 'opened' and challenge_id <> d.challenge_id and push_sent
                       from public.game_challenges where id = d2), 'joker: a different dare, opened at once, no push');
  perform tests.login(ben);
  perform public.answer_challenge(d2, false);
  reset role;
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id = ben;
  perform private.game_tick();
  d := tests.dare_of(ben);
  perform tests.login(ben);
  perform public.open_challenge(d.id);
  perform tests.expect_error(format('select public.use_joker(%L)', d.id), 'JOKER_ALREADY_USED', 'one joker per game');
  perform public.answer_challenge(d.id, false);
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Dares with another player: gender pairs, confirmation by the partner
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'b0000000-0000-4000-8000-000000000001';
  ben uuid := 'b0000000-0000-4000-8000-000000000002';
  cleo uuid := 'b0000000-0000-4000-8000-000000000003';
  dom uuid := 'b0000000-0000-4000-8000-000000000004';
  gid uuid := tests.get('g')::uuid;
  d public.game_challenges;
  st jsonb;
begin
  -- Only one dare, allowed between two women.
  update public.challenges set active = false;
  insert into public.challenges (mode, intensity, type, text_en, text_fr, allowed_gender_pairs, requires_validation)
  values ('chill', 1, 'other_player', 'Teach {target} a dance move.', 'Apprends un pas de danse à {target}.', '{ff}', true);

  perform tests.check(private.send_challenge(gid, ben) is null, 'man + only "ff" dare: nothing is sent');
  perform tests.check(private.send_challenge(gid, dom) is null, '"prefer not to say": only neutral dares');
  perform tests.check(private.send_challenge(gid, cleo) is not null, 'woman: the "ff" dare is sent');
  d := tests.dare_of(cleo);
  perform tests.check(d.target_id = ana, 'her partner is the only other woman playing');
  perform tests.check(d.open_deadline = now() + interval '3 minutes', 'with another player: 3 minutes to open');

  perform tests.login(cleo);
  st := public.get_game_state(gid);
  perform tests.check(st -> 'my_challenge' -> 'target' = 'null'::jsonb, 'partner hidden until opened');
  perform public.open_challenge(d.id);
  st := public.get_game_state(gid);
  perform tests.check(st -> 'my_challenge' ->> 'text' = 'Teach Ana a dance move.', 'partner''s pseudo in the text');
  perform public.answer_challenge(d.id, true);
  perform tests.check(public.report_challenge(d.id, true) = 'awaiting_validation', 'done: waits for a confirmation');
  perform tests.expect_error(format('select public.validate_challenge(%L, true)', d.id), 'CANNOT_VALIDATE_OWN', 'cannot confirm one''s own dare');
  reset role;

  perform tests.login(ana);
  st := public.get_game_state(gid);
  perform tests.check(jsonb_array_length(st -> 'to_validate') = 1 and (st -> 'to_validate' -> 0 ->> 'is_target')::boolean
                      and st -> 'to_validate' -> 0 ->> 'performer' = 'Cleo', 'Ana is asked to confirm');
  perform tests.check(public.validate_challenge(d.id, true) = 'success', 'Ana confirms');
  perform tests.check(tests.score(public.get_game_state(gid), cleo) = 1.5, 'Cleo: 0.5 + 1 = 1.5');
  perform tests.expect_error(format('select public.validate_challenge(%L, true)', d.id), 'CHALLENGE_NOT_AVAILABLE', 'confirmed once only');
  reset role;

  perform tests.login('b0000000-0000-4000-8000-000000000005');
  perform tests.expect_error(format('select public.validate_challenge(%L, true)', d.id), 'CHALLENGE_NOT_FOUND', 'outsiders cannot confirm');
  perform tests.expect_error(format('select public.get_game_state(%L)', gid), 'NOT_A_MEMBER', 'outsiders cannot read the game');
  reset role;

  update public.challenges set active = (type = 'self');
end $$;

-- ---------------------------------------------------------------------------
-- Zapped: not opened in time -> another player gets a dare
-- ---------------------------------------------------------------------------
do $$
declare
  ben uuid := 'b0000000-0000-4000-8000-000000000002';
  gid uuid := tests.get('g')::uuid;
  d public.game_challenges;
  newer public.game_challenges;
begin
  update public.game_players set next_challenge_at = now() + interval '1 hour' where game_id = gid;
  update public.game_players set next_challenge_at = now() - interval '1 second' where user_id = ben;
  perform private.game_tick();
  d := tests.dare_of(ben);
  update public.game_challenges set open_deadline = now() - interval '1 second' where id = d.id;
  perform private.game_tick();
  perform tests.check((select status from public.game_challenges where id = d.id) = 'zapped', 'not opened in time: zapped');
  select * into newer from public.game_challenges where reassigned_from = d.id;
  perform tests.check(newer.id is not null and newer.player_id <> ben and newer.status = 'sent',
    'the dare goes to another player at once');
  perform tests.check((select next_challenge_at > now() + interval '4 minutes' from public.game_players where user_id = ben),
    'the zapper does not get the next one right away');
  perform tests.check((select points from public.game_challenges where id = d.id) = 0, 'zapped = 0 point, no penalty');
end $$;

-- ---------------------------------------------------------------------------
-- End of the game, then the 10-minute "last call"
-- ---------------------------------------------------------------------------
do $$
declare
  ana  uuid := 'b0000000-0000-4000-8000-000000000001';
  ben  uuid := 'b0000000-0000-4000-8000-000000000002';
  cleo uuid := 'b0000000-0000-4000-8000-000000000003';
  dom  uuid := 'b0000000-0000-4000-8000-000000000004';
  gid  uuid := tests.get('g')::uuid;
  solo bigint := (select id from public.challenges where type = 'self' order by id limit 1);
  duo  bigint := (select id from public.challenges where type = 'other_player' order by id limit 1);
  ana_wait uuid; ben_acc uuid; cleo_acc uuid; dom_open uuid; dom_wait uuid;
  ana_before numeric; ben_before numeric;
  st jsonb;
begin
  -- A known situation just before the end: Ana waits for Cleo to confirm her
  -- dare, Ben and Cleo have accepted one, Dom has just opened one and also waits
  -- for Ben to confirm an older one.
  update public.game_challenges set status = 'cancelled'
  where game_id = gid and status in ('sent', 'opened', 'accepted', 'awaiting_validation');
  insert into public.game_challenges (game_id, player_id, target_id, challenge_id, status, open_deadline, opened_at, answer_deadline, answered_at)
  values (gid, ana, cleo, duo, 'awaiting_validation', now(), now(), now(), now()) returning id into ana_wait;
  insert into public.game_challenges (game_id, player_id, challenge_id, status, open_deadline, opened_at, answer_deadline, answered_at)
  values (gid, ben, solo, 'accepted', now(), now(), now(), now()) returning id into ben_acc;
  insert into public.game_challenges (game_id, player_id, challenge_id, status, open_deadline, opened_at, answer_deadline, answered_at)
  values (gid, cleo, solo, 'accepted', now(), now(), now(), now()) returning id into cleo_acc;
  insert into public.game_challenges (game_id, player_id, challenge_id, status, open_deadline, opened_at, answer_deadline)
  values (gid, dom, solo, 'opened', now() + interval '5 minutes', now(), now() + interval '1 minute') returning id into dom_open;
  insert into public.game_challenges (game_id, player_id, target_id, challenge_id, status, open_deadline, opened_at, answer_deadline, answered_at, sent_at)
  values (gid, dom, ben, duo, 'awaiting_validation', now(), now(), now(), now(), now() - interval '10 minutes') returning id into dom_wait;
  perform tests.login(ana);
  st := public.get_game_state(gid);
  ana_before := tests.score(st, ana);
  ben_before := tests.score(st, ben);
  perform tests.check(st -> 'game' -> 'last_call_until' = 'null'::jsonb, 'no last call while the game runs');
  reset role;

  update public.games set ends_at = now() - interval '1 second' where id = gid;
  perform private.game_tick();
  perform tests.check((select status from public.games where id = gid) = 'finished', 'time is up: game finished');
  perform tests.check((select status from public.game_challenges where id = dom_open) = 'cancelled',
    'at the end: a dare not yet accepted is cancelled');
  perform tests.check((select count(*) from public.game_challenges where game_id = gid and status in ('accepted', 'awaiting_validation')) = 4,
    'at the end: accepted dares and confirmations wait for the last call');

  perform tests.login(dom);
  perform tests.expect_error(format('select public.answer_challenge(%L, true)', dom_open), 'GAME_NOT_RUNNING',
    'after the end: no more accepting');
  reset role;

  perform tests.login(ben);
  st := public.get_game_state(gid);
  perform tests.check(st -> 'my_challenge' ->> 'status' = 'accepted' and (st -> 'game' ->> 'last_call_until')::timestamptz > now(),
    'last call: Ben still sees the dare he accepted, with the deadline');
  perform public.report_challenge(ben_acc, true);
  perform tests.check(tests.score(public.get_game_state(gid), ben) = ben_before + 1, 'last call: "I did it" still counts');
  reset role;

  perform tests.login(cleo);
  st := public.get_game_state(gid);
  perform tests.check(st -> 'my_challenge' ->> 'status' = 'accepted' and jsonb_array_length(st -> 'to_validate') = 2,
    'last call: Cleo sees her accepted dare and the 2 dares to confirm');
  perform public.validate_challenge(ana_wait, true);
  perform tests.check(tests.score(public.get_game_state(gid), ana) = ana_before + 1, 'last call: a confirmation still counts');
  reset role;

  -- 10 minutes later: scores are final.
  update public.games set closed_at = now() - private.last_call() - interval '1 second' where id = gid;
  perform private.game_tick();
  perform tests.check(not exists (select 1 from public.game_challenges where game_id = gid
                                  and status in ('sent', 'opened', 'accepted', 'awaiting_validation')),
    'after the last call: what is left is cancelled (0 point)');
  perform tests.login(cleo);
  perform tests.expect_error(format('select public.report_challenge(%L, true)', cleo_acc), 'GAME_NOT_RUNNING',
    'after the last call: too late to report');
  st := public.get_game_state(gid);
  perform tests.check(st -> 'game' ->> 'status' = 'finished' and tests.score(st, cleo) = 1.5
                      and st -> 'my_challenge' = 'null'::jsonb and jsonb_array_length(st -> 'to_validate') = 0,
    'the final scores stay readable, nothing left to do');
  perform tests.check(public.get_my_active_game() ->> 'status' = 'finished',
    'home still points to the finished game (to see the results)');
  reset role;
  update public.games set closed_at = now() - interval '13 hours' where id = gid;
  perform tests.login(cleo);
  perform tests.check(public.get_my_active_game() is null, '12 hours later: home is back to create / join');
  reset role;
  perform tests.login(ben);
  perform tests.expect_error(format('select public.validate_challenge(%L, true)', dom_wait), 'GAME_NOT_RUNNING',
    'after the last call: too late to confirm');
  reset role;

  update public.game_players set next_challenge_at = now() - interval '1 second' where game_id = gid;
  perform private.game_tick();
  perform tests.check(not exists (select 1 from public.game_challenges where game_id = gid and status = 'sent'),
    'no dare after the end');
end $$;

\echo 'ALL CORE LOOP TESTS PASSED'
rollback;
