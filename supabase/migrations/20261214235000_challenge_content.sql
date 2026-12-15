-- =============================================================================
-- Buzzdare — Milestone 5: the dare catalog comes from content files.
--   * content/challenges/<mode>.json (English + French), checked and turned
--     into SQL by scripts/content/build-challenges.mjs (npm run content:sql);
--   * every dare gets a stable key "<mode>-<10 hex>" (start of the MD5 of its
--     English text), so the import can update dares in place, and switch off
--     the ones removed from the files (games that used them keep them);
--   * dares of the game's intensity first, then the lower ones.
-- =============================================================================

alter table public.challenges add column key text;
update public.challenges set key = mode || '-' || left(md5(text_en), 10) where key is null;
alter table public.challenges alter column key set not null;
alter table public.challenges add constraint challenges_key_format check (key ~ '^[a-z]+-[0-9a-f]{10}$');
create unique index challenges_key on public.challenges (key);
comment on column public.challenges.key is
  'Stable id used by the content import: <mode>-<first 10 hex characters of md5(text_en)>.';

-- A dare added by hand (dashboard, tests) gets its key the same way as the import.
create function private.challenge_default_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key is null then
    new.key := new.mode::text || '-' || left(md5(new.text_en), 10);
  end if;
  return new;
end;
$$;

create trigger challenges_default_key
  before insert on public.challenges
  for each row execute function private.challenge_default_key();

create or replace function private.send_challenge(
  p_game_id uuid,
  p_player uuid,
  p_avoid_challenge bigint default null,
  p_reassigned_from uuid default null,
  p_open_now boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game   public.games%rowtype;
  v_gender public.gender;
  v_pick   record;
  v_target uuid;
  v_id     uuid;
begin
  select * into v_game from public.games g where g.id = p_game_id;
  if v_game.id is null or v_game.status <> 'running' then
    return null;
  end if;
  select pp.gender into v_gender from public.profile_private pp where pp.user_id = p_player;

  -- Dares of the game's mode and intensity (or lower): new ones first, the game's
  -- own intensity first, then at random.
  for v_pick in
    select c.*
    from public.challenges c
    where c.active and c.mode = v_game.mode and c.intensity <= v_game.intensity
      and c.id is distinct from p_avoid_challenge
      and (c.type = 'self' or c.mode = 'extreme' or 'any' = any (c.allowed_gender_pairs)
           or coalesce(v_gender, 'unspecified') <> 'unspecified')
    order by exists (select 1 from public.game_challenges u
                     where u.game_id = p_game_id and u.challenge_id = c.id),
             c.intensity <> v_game.intensity,
             random()
    limit 30
  loop
    v_target := null;
    if v_pick.type = 'other_player' then
      -- Another player of the game, playing, who fits the pair rule.
      select gp.user_id into v_target
      from public.game_players gp
      join public.profile_private tp on tp.user_id = gp.user_id
      where gp.game_id = p_game_id and gp.is_playing and gp.user_id <> p_player
        and private.pair_allowed(v_pick.allowed_gender_pairs, v_game.mode,
                                 coalesce(v_gender, 'unspecified'), tp.gender)
      order by random()
      limit 1;
      continue when v_target is null;
    end if;

    insert into public.game_challenges (
      game_id, player_id, target_id, challenge_id, status, open_deadline,
      opened_at, answer_deadline, reassigned_from, push_sent
    ) values (
      p_game_id, p_player, v_target, v_pick.id,
      case when p_open_now then 'opened'::public.challenge_status else 'sent'::public.challenge_status end,
      now() + private.open_window(v_pick.type = 'other_player'),
      case when p_open_now then now() end,
      case when p_open_now then now() + private.answer_window() end,
      p_reassigned_from,
      p_open_now  -- a joker swap happens in the app: no push
    )
    returning id into v_id;

    update public.game_players
    set next_challenge_at = now() + coalesce(private.next_delay(v_game.frequency), interval '1 day')
    where game_id = p_game_id and user_id = p_player;
    return v_id;
  end loop;
  return null;
end;
$$;
