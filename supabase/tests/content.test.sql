-- =============================================================================
-- Tests for the dare catalog: migration 20261215001240_challenge_content.sql and
-- supabase/seed/challenges.sql (imported twice by test-db.sh: importing again
-- must change nothing). One transaction, rolled back.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create schema tests;

create function tests.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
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

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;
grant select, insert, update on tests.vars to authenticated;

-- ---------------------------------------------------------------------------
-- The catalog
-- ---------------------------------------------------------------------------
do $$
declare
  m public.game_mode;
  n integer;
begin
  foreach m in array enum_range(null::public.game_mode) loop
    for i in 1..3 loop
      select count(*) into n from public.challenges c where c.mode = m and c.intensity = i and c.active;
      perform tests.check(n >= 30, format('%s, intensity %s: %s dares', m, i, n));
    end loop;
  end loop;

  -- Catalog v2 (15/12/2026) replaced every dare: only the 15 starter Chill dares of the
  -- core-loop migration are not in the files any more, switched off (never deleted).
  perform tests.check((select count(*) from public.challenges where not active) <= 15
                      and not exists (select 1 from public.challenges where not active and mode <> 'chill'),
    'only the old starter Chill dares are switched off, and they are kept');
  perform tests.check((select count(*) from public.challenges where active) = 630,
    'the 630 dares of the files are active');
  perform tests.check((select count(*) = count(distinct (mode, lower(text_en))) from public.challenges),
    'no English text twice in a mode');
  perform tests.check((select count(*) = count(distinct (mode, lower(text_fr))) from public.challenges),
    'no French text twice in a mode');
  perform tests.check((select bool_and(key = mode::text || '-' || left(md5(text_en), 10)) from public.challenges),
    'every key = mode + MD5 of the English text, exactly as the import script computes it');
  perform tests.check(not exists (select 1 from public.challenges
                                  where type = 'self' and (text_en like '%{target}%' or text_fr like '%{target}%')),
    '{target} only in dares with another player');
  -- 7 languages (15/12/2026): every active dare is translated, {target} kept in each text.
  perform tests.check(not exists (select 1 from public.challenges
                                  where active and (text_de is null or text_es is null or text_it is null
                                                    or text_nl is null or text_pt is null)),
    'every active dare exists in German, Spanish, Italian, Dutch and Portuguese');
  perform tests.check(not exists (select 1 from public.challenges
                                  where active and type = 'other_player'
                                    and not (text_de like '%{target}%' and text_es like '%{target}%'
                                             and text_it like '%{target}%' and text_nl like '%{target}%'
                                             and text_pt like '%{target}%')),
    'dares with another player name {target} in every language');
  perform tests.check(not exists (select 1 from public.challenges
                                  where type = 'self'
                                    and concat(text_de, text_es, text_it, text_nl, text_pt) like '%{target}%'),
    'no {target} in the translations of solo dares');
  perform tests.check((select count(*) = count(distinct (mode, lower(text_de))) and count(*) = count(distinct (mode, lower(text_es)))
                              and count(*) = count(distinct (mode, lower(text_it))) and count(*) = count(distinct (mode, lower(text_nl)))
                              and count(*) = count(distinct (mode, lower(text_pt)))
                       from public.challenges where active),
    'no translated text twice in a mode');
  perform tests.check(not exists (select 1 from public.challenges where mode in ('sneaky', 'duel') and type = 'self'),
    'Sneaky and Duel dares always involve another player');
  perform tests.check(not exists (select 1 from public.challenges
                                  where mode in ('couple', 'extreme') and not ('any' = any (allowed_gender_pairs))),
    'Couple and Extreme dares have no gender-pair restriction');
end $$;

-- A dare added by hand (dashboard) gets its key like the import does.
do $$
declare
  k text;
begin
  insert into public.challenges (mode, intensity, type, text_en, text_fr)
  values ('party', 1, 'self', 'A dare added by hand.', 'Un défi ajouté à la main.')
  returning key into k;
  perform tests.check(k = 'party-' || left(md5('A dare added by hand.'), 10), 'a dare added by hand gets its key');
  delete from public.challenges where key = k;
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures: Ana (female, Premium, admin), Ben (male), Cleo (female), Dom (prefers
-- not to say), in a running game. Each round below switches the game's mode.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'ana@test.dev'),
  ('d0000000-0000-4000-8000-000000000002', 'ben@test.dev'),
  ('d0000000-0000-4000-8000-000000000003', 'cleo@test.dev'),
  ('d0000000-0000-4000-8000-000000000004', 'dom@test.dev');

do $$
declare
  names text[] := array['Ana', 'Ben', 'Cleo', 'Dom'];
  genders public.gender[] := array['female', 'male', 'female', 'unspecified']::public.gender[];
begin
  for i in 1..4 loop
    perform tests.login(('d0000000-0000-4000-8000-00000000000' || i)::uuid);
    perform public.complete_onboarding('1990-03-03', true, true, names[i], genders[i], 'en');
    reset role;
  end loop;
  insert into private.user_plans (user_id, tier) values ('d0000000-0000-4000-8000-000000000001', 'premium');
end $$;

do $$
declare
  gid uuid;
  code text;
begin
  perform tests.login('d0000000-0000-4000-8000-000000000001');
  gid := public.create_game('party', 2::smallint, '1h', '5_10', 'plays');
  reset role;
  code := (select g.code from public.games g where g.id = gid);
  for i in 2..4 loop
    perform tests.login(('d0000000-0000-4000-8000-00000000000' || i)::uuid);
    perform public.join_game(code);
    reset role;
  end loop;
  perform tests.login('d0000000-0000-4000-8000-000000000001');
  perform public.start_game(gid);
  reset role;
  perform tests.put('g', gid::text);
end $$;

-- Every dare sent in the rounds below.
create table tests.sent (
  mode         public.game_mode,
  seq          integer,
  player       uuid,
  challenge_id bigint,
  intensity    smallint,
  target       uuid
);

-- Sends n dares in a row to one player, in the given mode and intensity.
create function tests.send_round(p_mode public.game_mode, p_intensity smallint, p_player uuid, n integer)
returns void
language plpgsql as $$
declare
  gid uuid := tests.get('g')::uuid;
  dare_id uuid;
  d public.game_challenges;
begin
  update public.games set mode = p_mode, intensity = p_intensity where id = gid;
  for i in 1..n loop
    dare_id := private.send_challenge(gid, p_player);
    if dare_id is null then
      raise exception 'FAIL [%: no dare could be sent (try %)]', p_mode, i;
    end if;
    select * into d from public.game_challenges where id = dare_id;
    insert into tests.sent
    values (p_mode, i, p_player, d.challenge_id,
            (select c.intensity from public.challenges c where c.id = d.challenge_id), d.target_id);
    -- A duel also goes to the opponent (milestone 6): free them for the next one.
    update public.game_challenges set status = 'cancelled', resolved_at = now()
    where game_id = gid and player_id <> p_player and status = 'sent';
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Every mode sends dares: the game's intensity first, then lower ones, never
-- higher, and no dare twice while others are left.
-- ---------------------------------------------------------------------------
do $$
declare
  ben uuid := 'd0000000-0000-4000-8000-000000000002';
  m public.game_mode;
begin
  foreach m in array array['chill', 'party', 'move', 'sneaky', 'duel', 'extreme']::public.game_mode[] loop
    perform tests.send_round(m, 2::smallint, ben, 50);
    perform tests.check(not exists (select 1 from tests.sent where mode = m and intensity > 2),
      format('%s: never above the game intensity', m));
    perform tests.check((select bool_and(intensity = 2) from tests.sent where mode = m and seq <= 20),
      format('%s: dares of the game intensity first', m));
    perform tests.check(not exists (select 1 from tests.sent a
                                    join tests.sent b on b.mode = a.mode and b.seq = a.seq + 1
                                    where a.mode = m and a.seq < 40 and b.intensity > a.intensity),
      format('%s: lower intensities only once those of the game are used', m));
    perform tests.check((select count(distinct challenge_id) from tests.sent where mode = m and seq <= 40) = 40,
      format('%s: no dare twice while others are left', m));
  end loop;
end $$;

-- Dom (prefers not to say) in Duel, where a few contests are for same-gender pairs only.
do $$
begin
  perform tests.send_round('duel', 3::smallint, 'd0000000-0000-4000-8000-000000000004', 40);
  perform tests.check(not exists (select 1 from tests.sent s join public.challenges c on c.id = s.challenge_id
                                  where s.player = 'd0000000-0000-4000-8000-000000000004'
                                    and not ('any' = any (c.allowed_gender_pairs))),
    '"prefer not to say": neutral dares only');
end $$;

-- Couple: only Ana and Ben play. Then a couple where one partner prefers not to say.
do $$
declare
  gid uuid := tests.get('g')::uuid;
  ana uuid := 'd0000000-0000-4000-8000-000000000001';
  ben uuid := 'd0000000-0000-4000-8000-000000000002';
  dom uuid := 'd0000000-0000-4000-8000-000000000004';
begin
  update public.game_players set is_playing = (user_id in (ana, ben)) where game_id = gid;
  perform tests.send_round('couple', 3::smallint, ben, 30);
  perform tests.check((select bool_and(intensity = 3) and count(distinct challenge_id) = 30
                       from tests.sent where mode = 'couple' and player = ben),
    'Couple, intensity 3: 30 different dares of intensity 3');
  perform tests.check((select bool_and(target = ana) from tests.sent where mode = 'couple' and target is not null),
    'Couple: the partner is always the other player');

  update public.game_players set is_playing = (user_id in (ana, dom)) where game_id = gid;
  delete from tests.sent where mode = 'couple';
  perform tests.send_round('couple', 2::smallint, ana, 30);
  perform tests.check((select count(*) from tests.sent where mode = 'couple' and target = dom) >= 25,
    'Couple: a partner who prefers not to say gets every kind of dare');
end $$;

-- Over all rounds: partners always fit the gender-pair rule, never oneself.
do $$
begin
  perform tests.check(not exists (
      select 1 from tests.sent s
      join public.challenges c on c.id = s.challenge_id
      join public.profile_private pp on pp.user_id = s.player
      join public.profile_private tp on tp.user_id = s.target
      where not private.pair_allowed(c.allowed_gender_pairs, s.mode, pp.gender, tp.gender)),
    'every partner fits the gender-pair rule of the dare');
  perform tests.check(not exists (select 1 from tests.sent where target = player), 'nobody is their own partner');
  perform tests.check(not exists (select 1 from tests.sent s join public.challenges c on c.id = s.challenge_id
                                  where (c.type = 'other_player') <> (s.target is not null)),
    'a partner exactly for the dares with another player');
end $$;

rollback;
