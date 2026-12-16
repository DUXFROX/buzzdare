-- =============================================================================
-- Tests for migration 20261215170000_languages.sql: dares and notifications in
-- 7 languages (English fallback), written-dare filter in the new languages.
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


-- ---------------------------------------------------------------------------
-- 1. Dares in the player's language, English when not translated
-- ---------------------------------------------------------------------------
do $$
declare
  cid bigint;
  someone uuid;
begin
  insert into auth.users (id, email) values ('d0000000-0000-4000-8000-000000000001', 'lena@test.dev');
  perform tests.login('d0000000-0000-4000-8000-000000000001');
  perform public.complete_onboarding('1995-05-05', true, true, 'Lena', 'female', 'de');
  reset role;
  someone := 'd0000000-0000-4000-8000-000000000001';

  insert into public.challenges (key, mode, intensity, type, text_en, text_fr, text_de, text_es,
                                 allowed_gender_pairs, requires_validation, active)
  values ('party-00000000a1', 'party', 1, 'other_player', 'Dance with {target}.', 'Danse avec {target}.',
          'Tanz mit {target}.', 'Baila con {target}.', array['any'], true, false)
  returning id into cid;
  perform tests.check(private.challenge_text(cid, someone, 'de') = 'Tanz mit Lena.', 'German text, {target} replaced');
  perform tests.check(private.challenge_text(cid, someone, 'es') = 'Baila con Lena.', 'Spanish text');
  perform tests.check(private.challenge_text(cid, someone, 'fr') = 'Danse avec Lena.', 'French still works');
  perform tests.check(private.challenge_text(cid, someone, 'it') = 'Dance with Lena.', 'not translated: English');
  perform tests.check(private.challenge_text(cid, someone, 'ja') = 'Dance with Lena.', 'unknown language: English');
  perform tests.expect_error(
    $q$insert into public.challenges (key, mode, intensity, type, text_en, text_fr, text_nl, active)
       values ('party-00000000a2', 'party', 1, 'self', 'Jump.', 'Saute.', 'x', false)$q$,
    'check', 'a translation has at least 5 characters');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Notification texts in 7 languages
-- ---------------------------------------------------------------------------
do $$
declare
  lang text;
  k text;
begin
  foreach lang in array array['en', 'fr', 'de', 'es', 'it', 'nl', 'pt'] loop
    foreach k in array array['dare_title', 'dare_body', 'duel_title', 'duel_body', 'secret_title', 'confirm_title', 'confirm_body'] loop
      perform tests.check(private.push_text(k, lang) is not null, format('push text %s in %s', k, lang));
    end loop;
  end loop;
  perform tests.check(private.push_text('dare_title', 'de') = 'Du wurdest gebuzzt! ⚡', 'German push title');
  perform tests.check(private.push_text('dare_title', 'ja') = 'You''ve been Buzzed! ⚡', 'unknown language: English push');
  perform tests.check(position('{' in private.push_text('dare_body', 'pt')) = 0, 'generic text: no dare inside');
end $$;

-- ---------------------------------------------------------------------------
-- 3. Written dares: the filter knows the new languages
-- ---------------------------------------------------------------------------
do $$
begin
  perform tests.check(private.dare_text_problem('Trink ein Bier auf ex', 'party') = 'DARE_TEXT_NOT_ALLOWED', 'German alcohol blocked');
  perform tests.check(private.dare_text_problem('Lauf auf die Straße', 'party') = 'DARE_TEXT_NOT_ALLOWED', 'German street (ß) blocked');
  perform tests.check(private.dare_text_problem('Bébete una cerveza', 'party') = 'DARE_TEXT_NOT_ALLOWED', 'Spanish alcohol blocked');
  perform tests.check(private.dare_text_problem('Spogliati davanti a tutti', 'extreme') = 'DARE_TEXT_NOT_ALLOWED', 'Italian undressing blocked');
  perform tests.check(private.dare_text_problem('Ga naakt dansen', 'party') = 'DARE_TEXT_NOT_ALLOWED', 'Dutch nudity blocked');
  perform tests.check(private.dare_text_problem('Beba uma cerveja', 'party') = 'DARE_TEXT_NOT_ALLOWED', 'Portuguese alcohol blocked');
  perform tests.check(private.dare_text_problem('Gib Lena einen Kuss', 'party') = 'DARE_TEXT_NOT_ALLOWED', 'German kiss outside Couple blocked');
  perform tests.check(private.dare_text_problem('Dale un beso a Lena', 'couple') is null, 'Spanish kiss fine in Couple');
  perform tests.check(private.dare_text_problem('Dale un abrazo a Lena', 'party') = 'DARE_TEXT_NOT_ALLOWED', 'Spanish hug outside Couple blocked');
  perform tests.check(private.dare_text_problem('Imita un pinguino per 20 secondi', 'party') is null, 'harmless Italian dare passes');
  perform tests.check(private.dare_text_problem('Doe 10 squats en zing een liedje', 'move') is null, 'harmless Dutch dare passes');
  perform tests.check(private.dare_text_problem('Tanz 20 Sekunden wie ein Roboter', 'party') is null, 'harmless German dare passes');
end $$;

rollback;
