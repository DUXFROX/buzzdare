-- =============================================================================
-- Tests for migration 20261215150000_push_receipts.sql: tokens of phones that
-- no longer take notifications are forgotten (Expo tickets and receipts).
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


insert into auth.users (id, email) values
  ('f0000000-0000-4000-8000-000000000001', 'pia@test.dev'),
  ('f0000000-0000-4000-8000-000000000002', 'quin@test.dev');
do $$
begin
  perform tests.login('f0000000-0000-4000-8000-000000000001');
  perform public.complete_onboarding('1990-03-03', true, true, 'Pia', 'female', 'en');
  perform public.register_push_token('ExponentPushToken[tokenPia_0123456789]', 'ios');
  reset role;
  perform tests.login('f0000000-0000-4000-8000-000000000002');
  perform public.complete_onboarding('1991-04-04', true, true, 'Quin', 'male', 'fr');
  perform public.register_push_token('ExponentPushToken[tokenQuin_0123456789]', 'android');
  reset role;
end $$;

do $$
declare
  pia uuid := 'f0000000-0000-4000-8000-000000000001';
  quin uuid := 'f0000000-0000-4000-8000-000000000002';
  gid uuid;
  req bigint;
  b private.push_batches;
begin
  -- Sending remembers which token each answer is about.
  gid := tests.new_game('chill', 1::smallint, '1h', '0_30', 'plays', array[pia, quin]);
  perform private.send_challenge(gid, pia);
  perform private.send_challenge(gid, quin);
  delete from private.push_batches;
  perform private.send_pushes();
  select * into b from private.push_batches order by request_id desc limit 1;
  perform tests.check(b.request_id = (select max(id) from net.requests)
                      and b.tokens @> array['ExponentPushToken[tokenPia_0123456789]', 'ExponentPushToken[tokenQuin_0123456789]'],
    'each push request keeps its tokens, in order');

  -- 1. Tickets: Pia accepted, Quin's phone is gone.
  insert into net._http_response (id, status_code, content) values (b.request_id, 200, jsonb_build_object('data', jsonb_build_array(
    case when b.tokens[1] like '%Pia%' then '{"status":"ok","id":"receipt-pia"}'::jsonb
         else '{"status":"error","message":"not registered","details":{"error":"DeviceNotRegistered"}}'::jsonb end,
    case when b.tokens[2] like '%Pia%' then '{"status":"ok","id":"receipt-pia"}'::jsonb
         else '{"status":"error","message":"not registered","details":{"error":"DeviceNotRegistered"}}'::jsonb end))::text);
  perform tests.check(private.check_push_results() = 1, 'one token removed from the tickets');
  perform tests.check(not exists (select 1 from private.push_tokens where user_id = quin), 'DeviceNotRegistered ticket: token deleted');
  perform tests.check(exists (select 1 from private.push_tokens where user_id = pia), 'the other token stays');
  perform tests.check(exists (select 1 from private.push_receipts where receipt_id = 'receipt-pia'), 'the accepted ticket waits for its receipt');
  perform tests.check(not exists (select 1 from private.push_batches where request_id = b.request_id), 'tickets read once');

  -- 2. Receipts asked for after 15 minutes, not before.
  perform private.check_push_results();
  perform tests.check((select check_request from private.push_receipts where receipt_id = 'receipt-pia') is null,
    'receipts are not asked for before 15 minutes');
  update private.push_receipts set sent_at = now() - interval '20 minutes';
  perform private.check_push_results();
  select check_request into req from private.push_receipts where receipt_id = 'receipt-pia';
  perform tests.check(req is not null and (select url from net.requests where id = req) like '%getReceipts'
                      and (select body from net.requests where id = req) = '{"ids": ["receipt-pia"]}'::jsonb,
    'after 15 minutes the receipts are asked for');

  -- 3. Receipt: Pia's phone does not take notifications any more.
  insert into net._http_response (id, status_code, content)
  values (req, 200, '{"data":{"receipt-pia":{"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}}}}');
  perform tests.check(private.check_push_results() = 1, 'one token removed from the receipts');
  perform tests.check(not exists (select 1 from private.push_tokens where user_id = pia), 'DeviceNotRegistered receipt: token deleted');
  perform tests.check(not exists (select 1 from private.push_receipts), 'receipts read once');

  -- A broken answer changes nothing and is not read again.
  insert into private.push_batches (request_id, tokens) values (987654, array['ExponentPushToken[nobody_0123456789]']);
  insert into net._http_response (id, status_code, content) values (987654, 502, 'Bad gateway');
  perform private.check_push_results();
  perform tests.check(not exists (select 1 from private.push_batches where request_id = 987654), 'error answers are dropped quietly');
end $$;

rollback;
