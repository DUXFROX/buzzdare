-- =============================================================================
-- Tests for migration 20261215020000_premium_options.sql: pause, the admin
-- sending dares (surprise or written, moderation, cooldown), games where the
-- admin decides, duels, confirmation pushes. One transaction, rolled back.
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
-- 1. Full-day Party game, admin "plays and sends": surprise dares, cooldown, pause
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  dom uuid := 'e0000000-0000-4000-8000-000000000004';
  gid uuid;
  st jsonb;
  d public.game_challenges;
  sent uuid;
begin
  gid := tests.new_game('party', 2::smallint, 'full_day', '5_10', 'plays_and_sends', array[ana, ben, cleo, dom]);
  perform tests.put('g1', gid::text);

  st := tests.state_as(ana, gid);
  perform tests.check((st -> 'game' ->> 'can_pause')::boolean and (st -> 'game' ->> 'admin_can_send')::boolean
                      and not (st -> 'game' ->> 'admin_can_write')::boolean,
    'full day + "plays and sends": pause possible, the admin sends but does not write');
  perform tests.check((tests.player(st, ben) ->> 'busy') = 'false', 'the admin sees who is busy');
  st := tests.state_as(ben, gid);
  perform tests.check(not (st -> 'game' ->> 'admin_can_send')::boolean and (tests.player(st, cleo) -> 'busy') = 'null'::jsonb,
    'players do not get the admin tools nor who is busy');

  perform tests.login(ana);
  sent := public.admin_send_challenge(gid, ben);
  reset role;
  d := tests.dare_of(ben);
  perform tests.check(d.id = sent and d.sent_by = ana and d.status = 'sent' and d.challenge_id is not null,
    'surprise dare: sent to the chosen player, marked as sent by the admin');
  perform tests.check(exists (select 1 from tests.pushes_to('ExponentPushToken[tokenBen_0123456789]') as m
                              where (m ->> 'title') = 'Ça buzze pour toi ! ⚡'),
    'the chosen player is buzzed at once (in their language)');
  st := tests.state_as(ben, gid);
  perform tests.check((st -> 'my_challenge' ->> 'from_admin')::boolean and st -> 'my_challenge' ->> 'text' is null,
    'the player sees the dare comes from the admin, text still hidden');

  perform tests.login(ana);
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L)', gid, ben), 'PLAYER_BUSY',
    'a player with a dare waiting cannot be chosen');
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L, %L)', gid, cleo, 'Sing a song for us.'),
    'ADMIN_CANNOT_WRITE', '"plays and sends": no written dares');
  reset role;
  perform tests.login(ben);
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L)', gid, cleo), 'NOT_GAME_ADMIN',
    'only the admin sends dares');
  reset role;
  perform tests.check((select admin_cooldown_minutes from public.games where id = gid) = 10,
    'plays and sends: 10-minute cooldown by default');
  perform tests.check(to_regprocedure('public.set_admin_cooldown(uuid, smallint)') is null,
    'the cooldown can no longer be changed during the game');

  -- Ben's dare is over: the cooldown still protects him for 10 minutes.
  update public.game_challenges set status = 'success', points = 1, resolved_at = now() where id = sent;
  perform tests.login(ana);
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L)', gid, ben), 'PLAYER_COOLDOWN',
    'chosen again too soon: cooldown');
  reset role;
  -- Same game created with "no cooldown" (simulated: the option is set at creation).
  update public.games set admin_cooldown_minutes = 0 where id = gid;
  perform tests.login(ana);
  sent := public.admin_send_challenge(gid, ben);
  reset role;
  perform tests.check(sent is not null, 'no cooldown: the same player can be chosen again');
  st := tests.state_as(ana, gid);
  perform tests.check((tests.player(st, ben) ->> 'busy')::boolean and tests.player(st, ben) ->> 'available_at' is not null,
    'the admin sees the player is busy, and when they can be chosen again');

  -- Ben pauses: the dare he has not opened is cancelled, he gets nothing, nobody pairs with him.
  perform tests.login(ben);
  perform tests.check(public.set_paused(gid, true) = 'paused', 'a player pauses');
  reset role;
  perform tests.check((select status from public.game_challenges where id = sent) = 'cancelled',
    'pausing cancels the dare not revealed yet (no point)');
  perform tests.check((tests.player(tests.state_as(cleo, gid), ben) ->> 'paused')::boolean, 'everyone sees who is paused');
  perform tests.login(ana);
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L)', gid, ben), 'PLAYER_PAUSED',
    'a paused player cannot be chosen');
  reset role;
  update public.game_players set next_challenge_at = now() - interval '1 minute' where game_id = gid and user_id = ben;
  perform private.game_tick();
  perform tests.check(tests.dare_of(ben) is null, 'the clock sends nothing to a paused player');
  for i in 1..25 loop
    perform private.send_challenge(gid, cleo);
    update public.game_challenges set status = 'cancelled' where game_id = gid and player_id = cleo and status = 'sent';
  end loop;
  perform tests.check(exists (select 1 from public.game_challenges where game_id = gid and player_id = cleo and target_id is not null)
                      and not exists (select 1 from public.game_challenges where game_id = gid and player_id = cleo and target_id = ben),
    'a paused player is nobody''s partner');

  perform tests.login(ben);
  perform tests.check(public.set_paused(gid, false) = 'playing', 'the player comes back');
  reset role;
  perform tests.check((select paused_at is null and next_challenge_at between now() + interval '5 minutes' and now() + interval '10 minutes'
                       from public.game_players where game_id = gid and user_id = ben),
    'back in the game: next dare within the game frequency');

  perform tests.login('e0000000-0000-4000-8000-000000000005');
  perform tests.expect_error(format('select public.set_paused(%L, true)', gid), 'NOT_A_MEMBER', 'outsiders cannot pause');
  reset role;
end $$;

-- A one-hour game: no pause.
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  gid uuid;
begin
  gid := tests.new_game('chill', 1::smallint, '1h', '5_10', 'plays', array[ana, ben]);
  perform tests.login(ben);
  perform tests.expect_error(format('select public.set_paused(%L, true)', gid), 'PAUSE_NOT_AVAILABLE',
    'one-hour game: no pause');
  reset role;
  perform tests.login(ana);
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L)', gid, ben), 'ADMIN_CANNOT_SEND',
    'admin who only plays, automatic dares: the admin does not send');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- 2. "Controls everything": written dares, the check, confirmation by the admin
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  gid uuid;
  st jsonb;
  d public.game_challenges;
  sent uuid;
  bad text[] := array[
    'Drink a beer in one go.', 'Bois une BIÈRE cul sec.', 'Prends un shot de vodka.', 'Danse nue dans le salon.',
    'Strip-tease pour le groupe.', 'Envoie un message à un inconnu.', 'Va crier dehors.', 'Grimpe sur le toit.',
    'Retiens ta respiration 2 minutes.', 'Regarde https://example.com maintenant.', 'Va sur buzzdare.com et like.',
    'Appelle le 06 12 34 56 78 et dis bonjour.', 'Fais un bisou à quelqu''un.', 'Give a hug to everyone.',
    'Traite Ben de connard.'
  ];
  good text[] := array[
    'Imite un pingouin pendant 20 secondes.', 'Raconte ta journée comme si tu étais en retard.',
    'Fais 10 squats en chantant.', 'Do your best robot dance.', 'Mime ton film préféré.'
  ];
  t text;
begin
  gid := tests.new_game('chill', 2::smallint, 'full_day', '5_10', 'controls', array[ana, ben, cleo]);
  perform tests.put('g2', gid::text);
  st := tests.state_as(ana, gid);
  perform tests.check((st -> 'game' ->> 'admin_can_write')::boolean, '"controls everything": the admin writes dares');

  perform tests.login(ana);
  perform tests.expect_error(format('select public.set_paused(%L, true)', gid), 'NOT_PLAYING',
    'an admin who does not play has nothing to pause');
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L)', gid, ana), 'PLAYER_NOT_PLAYING',
    'an admin who does not play gets no dare');
  foreach t in array bad loop
    perform tests.expect_error(format('select public.admin_send_challenge(%L, %L, %L)', gid, ben, t),
      'DARE_TEXT_NOT_ALLOWED', 'refused: ' || t);
  end loop;
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L, %L)', gid, ben, ' Hi '),
    'DARE_TEXT_TOO_SHORT', 'refused: too short');
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L, %L)', gid, ben, repeat('Dance! ', 30)),
    'DARE_TEXT_TOO_LONG', 'refused: over 200 characters');
  reset role;
  foreach t in array good loop
    perform tests.check(private.dare_text_problem(t, 'chill') is null, 'allowed: ' || t);
  end loop;
  perform tests.check(private.dare_text_problem('Fais un bisou sur la joue de ton chéri.', 'couple') is null,
    'kisses are fine in Couple mode');
  perform tests.check(tests.dare_of(ben) is null, 'refused texts send nothing');

  perform tests.login(ana);
  sent := public.admin_send_challenge(gid, ben, '  Imite   un pingouin pendant 20 secondes.  ');
  reset role;
  d := tests.dare_of(ben);
  perform tests.check(d.id = sent and d.custom_text = 'Imite un pingouin pendant 20 secondes.' and d.challenge_id is null,
    'written dare sent, spaces tidied');
  st := tests.state_as(ben, gid);
  perform tests.check(st -> 'my_challenge' ->> 'text' is null and (st -> 'my_challenge' ->> 'written')::boolean,
    'written dare: hidden until opened too');
  perform tests.login(ben);
  perform public.open_challenge(sent);
  st := public.get_game_state(gid);
  perform tests.check(st -> 'my_challenge' ->> 'text' = 'Imite un pingouin pendant 20 secondes.'
                      and (st -> 'my_challenge' ->> 'requires_validation')::boolean,
    'opened: the player reads the text; someone must confirm it');
  perform public.answer_challenge(sent, true);
  perform tests.check(public.report_challenge(sent, true) = 'awaiting_validation', '"done": waits for a confirmation');
  reset role;
  perform private.send_pushes();
  perform tests.check(exists (select 1 from tests.pushes_to('ExponentPushToken[tokenAna_0123456789]') as m
                              where m ->> 'title' = 'A dare needs your confirmation'
                                and m -> 'data' ->> 'type' = 'confirm'),
    'the admin who wrote it is asked to confirm (generic push)');
  perform tests.check(not exists (select 1 from net.requests r, jsonb_array_elements(r.body) m
                                  where m::text like '%pingouin%'), 'no push ever contains the dare text');
  st := tests.state_as(ana, gid);
  perform tests.check((st -> 'to_validate' -> 0 ->> 'written')::boolean, 'the admin sees it to confirm');
  perform tests.login(ana);
  perform tests.check(public.validate_challenge(sent, true) = 'success', 'the admin confirms');
  reset role;
  perform tests.check((select points from public.game_challenges where id = sent) = 1, 'written dare done: 1 point');

  -- A written dare can be swapped with the joker for a dare of the catalog.
  perform tests.login(ana);
  sent := public.admin_send_challenge(gid, cleo, 'Fais 10 squats en chantant.');
  reset role;
  perform tests.login(cleo);
  perform public.open_challenge(sent);
  sent := public.use_joker(sent);
  reset role;
  select * into d from public.game_challenges where id = sent;
  perform tests.check(d.status = 'opened' and d.challenge_id is not null and d.custom_text is null,
    'joker on a written dare: a dare of the catalog instead');
end $$;

-- ---------------------------------------------------------------------------
-- 3. The admin decides (frequency): nothing automatic, nothing passed on
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  gid uuid;
  sent uuid;
  n integer;
begin
  gid := tests.new_game('party', 1::smallint, '1h', 'admin', 'plays', array[ana, ben, cleo]);
  perform private.game_tick();
  update public.game_players set next_challenge_at = now() - interval '1 minute' where game_id = gid;
  perform private.game_tick();
  perform tests.check(not exists (select 1 from public.game_challenges where game_id = gid),
    'the admin decides: the clock sends nothing');

  perform tests.login(ana);
  perform tests.expect_error(format('select public.admin_send_challenge(%L, %L, %L)', gid, ana, 'Fais 10 squats en chantant.'),
    'CANNOT_WRITE_FOR_SELF', 'no written dare for oneself');
  perform tests.check(public.admin_send_challenge(gid, ana) is not null, 'a playing admin can buzz themselves (surprise)');
  sent := public.admin_send_challenge(gid, ben, 'Mime ton film préféré.');
  reset role;
  select count(*) into n from public.game_challenges where game_id = gid;
  update public.game_challenges set open_deadline = now() - interval '1 second' where id = sent;
  perform private.game_tick();
  perform tests.check((select status from public.game_challenges where id = sent) = 'zapped'
                      and (select count(*) from public.game_challenges where game_id = gid) = n,
    'not opened in time: zapped, and not passed on (the admin decides)');
end $$;

-- ---------------------------------------------------------------------------
-- 4. Duels
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  dom uuid := 'e0000000-0000-4000-8000-000000000004';
  gid uuid;
  a public.game_challenges;
  b public.game_challenges;
  st jsonb;
  n integer;
  v_id uuid;
begin
  gid := tests.new_game('duel', 1::smallint, '1h', '5_10', 'plays', array[ana, ben, cleo, dom]);
  perform tests.put('g4', gid::text);

  -- Ben is sent a duel: his opponent gets it too, both are buzzed.
  v_id := private.send_challenge(gid, ben);
  select * into a from public.game_challenges where id = v_id;
  select * into b from public.game_challenges where duel_id = a.id and id <> a.id;
  perform tests.check(a.duel_id = a.id and b.player_id = a.target_id and b.target_id = ben
                      and b.challenge_id = a.challenge_id and b.status = 'sent',
    'duel: the opponent gets the same duel');
  perform tests.check((select next_challenge_at > now() from public.game_players where game_id = gid and user_id = b.player_id),
    'the opponent''s next dare is pushed back too');
  perform private.send_pushes();
  perform tests.check((select bool_and(push_sent) from public.game_challenges where duel_id = a.id), 'both are buzzed');

  -- The opponent declines: the duel is off for both.
  perform tests.login(b.player_id);
  perform public.open_challenge(b.id);
  perform public.answer_challenge(b.id, false);
  reset role;
  perform tests.check((select status = 'cancelled' and points = 0 from public.game_challenges where id = a.id),
    'one side declines: the duel is off for the other (no point)');

  -- A duel played: Ben says he won, his opponent says they lost.
  v_id := private.send_challenge(gid, ben);
  select * into a from public.game_challenges where id = v_id;
  select * into b from public.game_challenges where duel_id = a.id and id <> a.id;
  perform tests.login(ben);
  perform public.open_challenge(a.id);
  perform public.answer_challenge(a.id, true);
  reset role;
  perform tests.login(b.player_id);
  perform public.open_challenge(b.id);
  perform public.answer_challenge(b.id, true);
  reset role;
  perform tests.login(ben);
  perform tests.check(public.report_challenge(a.id, true) = 'awaiting_validation', 'first answer: waits for the opponent');
  st := public.get_game_state(gid);
  perform tests.check((st -> 'my_challenge' -> 'duel' ->> 'my_claim')::boolean
                      and not (st -> 'my_challenge' -> 'duel' ->> 'opponent_answered')::boolean,
    'Ben sees his answer and that his opponent has not answered yet');
  reset role;
  st := tests.state_as(b.player_id, gid);
  perform tests.check((st -> 'my_challenge' -> 'duel' ->> 'opponent_answered')::boolean
                      and st -> 'my_challenge' -> 'duel' -> 'my_claim' = 'null'::jsonb,
    'the opponent sees Ben has answered (not what)');
  perform tests.check(not exists (select 1 from jsonb_array_elements(tests.state_as(
                        (select user_id from public.game_players where game_id = gid and user_id not in (ben, b.player_id) limit 1),
                        gid) -> 'to_validate')),
    'duels are not in the witnesses'' list');
  perform tests.login((select user_id from public.game_players where game_id = gid and user_id not in (ben, b.player_id) limit 1));
  perform tests.expect_error(format('select public.validate_challenge(%L, true)', a.id), 'DUEL_SETTLED_BY_PLAYERS',
    'a witness cannot settle a duel');
  reset role;
  perform private.send_pushes();
  perform tests.check((select confirm_push_sent from public.game_challenges where id = a.id),
    'the opponent is told Ben has given his result');
  perform tests.login(b.player_id);
  perform tests.check(public.report_challenge(b.id, false) = 'failed', 'the opponent says they lost');
  reset role;
  perform tests.check((select status = 'success' and points = 1 from public.game_challenges where id = a.id)
                      and (select status = 'failed' and points = 0.5 from public.game_challenges where id = b.id),
    'both agree: winner 1 point, loser 0.5');

  -- Both say they won: no winner, 0.5 each.
  v_id := private.send_challenge(gid, ben);
  select * into a from public.game_challenges where id = v_id;
  select * into b from public.game_challenges where duel_id = a.id and id <> a.id;
  update public.game_challenges set status = 'accepted', opened_at = now(), answered_at = now(),
                                    answer_deadline = now() + interval '1 minute'
  where id in (a.id, b.id);
  perform tests.login(ben);
  perform public.report_challenge(a.id, true);
  reset role;
  perform tests.login(b.player_id);
  perform public.report_challenge(b.id, true);
  reset role;
  perform tests.check((select bool_and(status = 'failed' and points = 0.5) from public.game_challenges where id in (a.id, b.id)),
    'they disagree: 0.5 each');

  -- Nobody opens: both sides end, and the duel is not passed on to someone else.
  v_id := private.send_challenge(gid, ben);
  select * into a from public.game_challenges where id = v_id;
  select * into b from public.game_challenges where duel_id = a.id and id <> a.id;
  select count(*) into n from public.game_challenges where game_id = gid;
  update public.game_challenges set open_deadline = now() - interval '1 second' where id = b.id;
  perform private.game_tick();
  perform tests.check((select status from public.game_challenges where id = b.id) = 'zapped'
                      and (select status from public.game_challenges where id = a.id) = 'cancelled'
                      and not exists (select 1 from public.game_challenges where reassigned_from = b.id),
    'not opened in time: duel off for both, not passed on');

  -- Joker during a duel: the old duel is off, a new one starts.
  update public.game_challenges set status = 'cancelled' where game_id = gid and status in ('sent', 'opened', 'accepted');
  v_id := private.send_challenge(gid, ben);
  select * into a from public.game_challenges where id = v_id;
  select * into b from public.game_challenges where duel_id = a.id and id <> a.id;
  perform tests.login(ben);
  perform public.open_challenge(a.id);
  v_id := public.use_joker(a.id);
  reset role;
  select * into a from public.game_challenges where id = v_id;
  perform tests.check((select status from public.game_challenges where id = b.id) = 'cancelled'
                      and a.status = 'opened' and a.duel_id = a.id
                      and exists (select 1 from public.game_challenges where duel_id = a.id and id <> a.id and status = 'sent'),
    'joker: the old duel is off, a new duel is opened at once');

  -- Pausing ends a duel not opened yet (full-day games only, checked in part 1).
end $$;

-- ---------------------------------------------------------------------------
-- 5. Sneaky: the target is told when the secret mission is revealed
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  gid uuid;
  d public.game_challenges;
  v_id uuid;
begin
  gid := tests.new_game('sneaky', 1::smallint, '1h', '5_10', 'plays', array[ana, ben]);
  v_id := private.send_challenge(gid, ana);
  select * into d from public.game_challenges where id = v_id;
  perform tests.check(d.target_id = ben, 'secret mission on the other player');
  perform tests.check(tests.state_as(ben, gid) -> 'to_validate' = '[]'::jsonb, 'the target knows nothing yet');
  perform tests.login(ana);
  perform public.open_challenge(d.id);
  perform public.answer_challenge(d.id, true);
  perform public.report_challenge(d.id, true);
  reset role;
  perform private.send_pushes();
  perform tests.check(exists (select 1 from tests.pushes_to('ExponentPushToken[tokenBen_0123456789]') as m
                              where m ->> 'title' like '%mission secrète%'),
    'revealed: the target gets "you were the target of a secret mission!" (in French for Ben)');
  perform tests.check((tests.state_as(ben, gid) -> 'to_validate' -> 0 ->> 'is_target')::boolean,
    'the target sees the mission and confirms it');
end $$;

-- ---------------------------------------------------------------------------
-- 6. The cooldown is a game option, chosen at creation (15/12/2026)
-- ---------------------------------------------------------------------------
do $$
declare
  ana uuid := 'e0000000-0000-4000-8000-000000000001';
  ben uuid := 'e0000000-0000-4000-8000-000000000002';
  cleo uuid := 'e0000000-0000-4000-8000-000000000003';
  gid uuid;
  sent uuid;
  code text;
begin
  update public.games set status = 'finished', closed_at = now() - interval '1 hour'
  where status in ('lobby', 'running');

  -- Plays and sends, 30 minutes chosen.
  perform tests.login(ana);
  gid := public.create_game('party', 1::smallint, '1h', '5_10', 'plays_and_sends', 30::smallint);
  reset role;
  perform tests.check((select admin_cooldown_minutes from public.games where id = gid) = 30,
    'plays and sends: the cooldown chosen at creation is kept');
  perform tests.check((tests.state_as(ana, gid) -> 'game' ->> 'admin_cooldown_minutes')::int = 30,
    'the app sees the chosen cooldown');
  perform tests.login(ana);
  perform public.cancel_game(gid);
  perform tests.expect_error(
    'select public.create_game(''party'', 1::smallint, ''1h'', ''5_10'', ''plays_and_sends'', 500::smallint)',
    'INVALID_GAME_OPTIONS', 'cooldown between 0 and 120 minutes');

  -- Controls everything (does not play): no limit, whatever is sent.
  gid := public.create_game('party', 1::smallint, '1h', '5_10', 'controls', 30::smallint);
  reset role;
  perform tests.check((select admin_cooldown_minutes from public.games where id = gid) = 0,
    'the admin who does not play has no cooldown');
  code := (select g.code from public.games g where g.id = gid);
  perform tests.login(ben); perform public.join_game(code); reset role;
  perform tests.login(cleo); perform public.join_game(code); reset role;
  perform tests.login(ana);
  perform public.start_game(gid);
  sent := public.admin_send_challenge(gid, ben);
  reset role;
  update public.game_challenges set status = 'success', points = 1, resolved_at = now() where id = sent;
  perform tests.login(ana);
  sent := public.admin_send_challenge(gid, ben);
  reset role;
  perform tests.check(sent is not null, 'not playing: the same player can be buzzed again at once');
  update public.games set status = 'finished', closed_at = now() - interval '1 hour' where id = gid;

  -- "Admin decides" while playing: the cooldown applies.
  perform tests.login(ana);
  gid := public.create_game('party', 1::smallint, '1h', 'admin', 'plays', 5::smallint);
  reset role;
  perform tests.check((select admin_cooldown_minutes from public.games where id = gid) = 5,
    '"admin decides" while playing: cooldown kept');
  update public.games set status = 'finished', closed_at = now() - interval '1 hour' where id = gid;

  -- Plays only (does not send): nothing to limit.
  perform tests.login(ana);
  gid := public.create_game('party', 1::smallint, '1h', '5_10', 'plays', 30::smallint);
  reset role;
  perform tests.check((select admin_cooldown_minutes from public.games where id = gid) = 0,
    'the admin who only plays sends nothing: no cooldown stored');
  update public.games set status = 'finished', closed_at = now() - interval '1 hour' where id = gid;

  -- Free plan: the default 10 min is fine, choosing another value needs Standard.
  perform tests.login(cleo);
  perform tests.expect_error(
    'select public.create_game(''chill'', 1::smallint, ''1h'', ''5_10'', ''plays_and_sends'', 0::smallint)',
    'PLAN_REQUIRED_STANDARD', 'free plan: choosing the cooldown needs Standard');
  gid := public.create_game('chill', 1::smallint, '1h', '5_10', 'plays_and_sends');
  reset role;
  perform tests.check((select admin_cooldown_minutes from public.games where id = gid) = 10,
    'free plan: plays and sends with the default 10 minutes');
end $$;

rollback;
