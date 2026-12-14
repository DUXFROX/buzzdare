-- =============================================================================
-- Buzzdare — Milestone 3: the core loop.
--   * a catalog of dares (texts in English and French, never sent to phones
--     before they are opened);
--   * each running game sends dares to its players at random times (Cron, every
--     minute), with a GENERIC push ("You've been Buzzed!"), never the dare text;
--   * state machine per dare, all on the server:
--       sent -> opened -> accepted -> success | failed
--                      -> declined (or no answer within 60 s)
--       sent -> zapped (not opened in time: 10 min, 3 min with another player)
--            -> a new dare goes to ANOTHER player; the zapper waits a full cycle
--       opened -> swapped (joker, once per game)
--       accepted (with another player) -> awaiting_validation -> success | failed
--       game over: dares not yet accepted are cancelled; for 10 more minutes
--       ("last call") players can still report the dares they had accepted and
--       confirm the others'; after that whatever is left is cancelled (0 point)
--   * scores: success 1, failed 0.5, declined / zapped 0.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Rules (easy-to-change constants)
-- ---------------------------------------------------------------------------
create function private.open_window(p_other_player boolean)
returns interval language sql immutable set search_path = '' as $$
  select case when p_other_player then interval '3 minutes' else interval '10 minutes' end
$$;
create function private.answer_window()
returns interval language sql immutable set search_path = '' as $$ select interval '60 seconds' $$;
-- A little extra time for the network before an answer counts as late.
create function private.answer_grace()
returns interval language sql immutable set search_path = '' as $$ select interval '5 seconds' $$;
-- After the end of a game: time left to finish the dares accepted before the end.
create function private.last_call()
returns interval language sql immutable set search_path = '' as $$ select interval '10 minutes' $$;

-- Random wait before a player's next dare, within the game's frequency range.
create function private.next_delay(p_frequency public.challenge_frequency)
returns interval
language sql
volatile
set search_path = ''
as $$
  select case p_frequency
    when '5_10'  then interval '5 minutes'  + random() * interval '5 minutes'
    when '0_30'  then interval '1 minute'   + random() * interval '29 minutes'
    when '30_60' then interval '30 minutes' + random() * interval '30 minutes'
    else null  -- 'admin': the admin sends dares (milestone 6)
  end
$$;

-- ---------------------------------------------------------------------------
-- Types and tables
-- ---------------------------------------------------------------------------
create type public.challenge_type as enum ('self', 'other_player');
create type public.challenge_status as enum (
  'sent', 'opened', 'accepted', 'declined', 'awaiting_validation',
  'success', 'failed', 'zapped', 'swapped', 'cancelled'
);

-- The catalog. {target} in a text is replaced by the other player's pseudo.
-- allowed_gender_pairs (dares with another player): 'any', or the pairs allowed
-- among 'mm', 'ff', 'mf'. Players who prefer not to say get 'any' dares only.
-- Extreme mode ignores pairs (spec). Milestone 5 adds the full content.
create table public.challenges (
  id                   bigint generated always as identity primary key,
  mode                 public.game_mode not null,
  intensity            smallint not null check (intensity between 1 and 3),
  type                 public.challenge_type not null default 'self',
  text_en              text not null check (char_length(text_en) between 5 and 300),
  text_fr              text not null check (char_length(text_fr) between 5 and 300),
  allowed_gender_pairs text[] not null default '{any}'
    check (allowed_gender_pairs <> '{}' and allowed_gender_pairs <@ array['any', 'mm', 'ff', 'mf']),
  requires_validation  boolean not null default false,
  tags                 text[] not null default '{}',
  active               boolean not null default true,
  created_at           timestamptz not null default now(),
  constraint challenges_target_in_text check (type = 'self' or (text_en like '%{target}%' and text_fr like '%{target}%'))
);
create index challenges_pick on public.challenges (mode, intensity) where active;
comment on table public.challenges is 'Dare catalog. Never readable by the app: a dare is revealed only to its player, when opened.';

-- One dare sent to one player in one game.
create table public.game_challenges (
  id              uuid primary key default gen_random_uuid(),
  game_id         uuid not null references public.games (id) on delete cascade,
  player_id       uuid not null references public.profiles (id) on delete cascade,
  target_id       uuid references public.profiles (id) on delete set null,
  challenge_id    bigint not null references public.challenges (id),
  status          public.challenge_status not null default 'sent',
  points          numeric(3, 1) not null default 0,
  sent_at         timestamptz not null default now(),
  open_deadline   timestamptz not null,
  opened_at       timestamptz,
  answer_deadline timestamptz,
  answered_at     timestamptz,
  resolved_at     timestamptz,
  validated_by    uuid references public.profiles (id) on delete set null,
  reassigned_from uuid references public.game_challenges (id) on delete set null,
  push_sent       boolean not null default false
);
create index game_challenges_player on public.game_challenges (game_id, player_id, status);
create index game_challenges_to_open on public.game_challenges (open_deadline) where status = 'sent';
create index game_challenges_to_answer on public.game_challenges (answer_deadline) where status = 'opened';
create index game_challenges_push on public.game_challenges (sent_at) where not push_sent;
create index game_challenges_challenge on public.game_challenges (challenge_id);
comment on table public.game_challenges is 'Dares of a game. The app reads them only through get_game_state (texts are private).';

-- Per-player game state.
alter table public.game_players
  add column joker_used boolean not null default false,
  add column next_challenge_at timestamptz;

-- Expo push tokens (one device = one token = one user).
create table private.push_tokens (
  token      text primary key check (token ~ '^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{10,200}\]$'),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user on private.push_tokens (user_id);

alter table public.challenges enable row level security;
alter table public.game_challenges enable row level security;
alter table private.push_tokens enable row level security;
-- No policies: dares are only reached through the RPCs below.
revoke all on public.challenges, public.game_challenges from anon, authenticated;
revoke all on private.push_tokens from public, anon, authenticated;

-- Lobby/game screens refresh when a dare changes (same private channel, no data).
create trigger game_challenges_broadcast
  after insert or update or delete on public.game_challenges
  for each row execute function private.broadcast_game_change();

-- ---------------------------------------------------------------------------
-- Picking and sending dares
-- ---------------------------------------------------------------------------

-- A dare that is still waiting for this player (blocks a new one).
create function private.has_active_challenge(p_game_id uuid, p_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_challenges c
    where c.game_id = p_game_id and c.player_id = p_player
      and c.status in ('sent', 'opened', 'accepted')
  )
$$;

-- Gender pair rule for a dare between two players.
create function private.pair_allowed(
  p_pairs text[], p_mode public.game_mode, p_a public.gender, p_b public.gender
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_mode = 'extreme' then true
    when 'any' = any (p_pairs) then true
    when p_a = 'unspecified' or p_b = 'unspecified' then false
    else (case when p_a = p_b then (case when p_a = 'male' then 'mm' else 'ff' end) else 'mf' end) = any (p_pairs)
  end
$$;

-- Creates a dare for a player (status "sent", or "opened" for a joker swap).
-- Returns its id, or null when no dare fits (empty catalog, no possible partner).
create function private.send_challenge(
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

  -- Dares of the game's mode and intensity (or lower), new ones first, then at random.
  for v_pick in
    select c.*
    from public.challenges c
    where c.active and c.mode = v_game.mode and c.intensity <= v_game.intensity
      and c.id is distinct from p_avoid_challenge
      and (c.type = 'self' or c.mode = 'extreme' or 'any' = any (c.allowed_gender_pairs)
           or coalesce(v_gender, 'unspecified') <> 'unspecified')
    order by exists (select 1 from public.game_challenges u
                     where u.game_id = p_game_id and u.challenge_id = c.id), random()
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

-- Generic push for every new dare not notified yet. Never the dare text.
create function private.send_pushes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
  v_count    integer;
begin
  with pending as (
    select c.id, c.game_id, c.player_id
    from public.game_challenges c
    where not c.push_sent and c.status = 'sent'
    order by c.sent_at
    limit 100
    for update skip locked
  ), marked as (
    update public.game_challenges c set push_sent = true
    from pending p where c.id = p.id
    returning c.game_id, c.player_id
  )
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', case when pp.locale = 'fr' then 'Tu as été Buzzé ! ⚡' else 'You''ve been Buzzed! ⚡' end,
           'body', case when pp.locale = 'fr' then 'Ouvre Buzzdare pour découvrir ton défi.' else 'Open Buzzdare to see your dare.' end,
           'sound', 'default',
           'priority', 'high',
           'channelId', 'dares',
           'data', jsonb_build_object('type', 'dare', 'game_id', m.game_id)
         )), count(*)
  into v_messages, v_count
  from marked m
  join private.push_tokens t on t.user_id = m.player_id
  join public.profile_private pp on pp.user_id = m.player_id;

  if v_messages is not null and exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'net' and p.proname = 'http_post'
  ) then
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_messages,
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
      );
    exception when others then
      raise warning 'Push sending failed: %', sqlerrm;
    end;
  end if;
  return coalesce(v_count, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- The clock: runs every minute (Cron). Safe to run more often.
-- ---------------------------------------------------------------------------
create function private.game_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_other uuid;
begin
  -- 1. Games past their end time are over. Dares not yet accepted are cancelled;
  --    accepted ones (and confirmations) get the "last call" window, then are
  --    cancelled too if still open (no confirmation = no point, as the spec says).
  update public.games set status = 'finished', closed_at = now()
  where status = 'running' and ends_at <= now();
  update public.game_challenges c set status = 'cancelled', resolved_at = now()
  from public.games g
  where g.id = c.game_id and g.status <> 'running'
    and (c.status in ('sent', 'opened')
         or (c.status in ('accepted', 'awaiting_validation')
             and (g.status = 'cancelled' or g.closed_at is null or g.closed_at <= now() - private.last_call())));

  -- 2. Opened but not answered within 60 s: declined (0 point).
  update public.game_challenges
  set status = 'declined', answered_at = now(), resolved_at = now(), points = 0
  where status = 'opened' and answer_deadline + private.answer_grace() < now();

  -- 3. Not opened in time: zapped (no penalty). The dare goes to ANOTHER player;
  --    the zapper waits a whole cycle before the next one.
  for r in
    select c.* from public.game_challenges c
    where c.status = 'sent' and c.open_deadline < now()
    for update skip locked
  loop
    update public.game_challenges set status = 'zapped', resolved_at = now() where id = r.id;
    update public.game_players gp
    set next_challenge_at = now() + coalesce(private.next_delay(g.frequency), interval '1 day')
    from public.games g
    where g.id = gp.game_id and gp.game_id = r.game_id and gp.user_id = r.player_id;

    select gp.user_id into v_other
    from public.game_players gp
    where gp.game_id = r.game_id and gp.is_playing and gp.user_id <> r.player_id
      and not private.has_active_challenge(r.game_id, gp.user_id)
    order by random()
    limit 1;
    if v_other is not null then
      perform private.send_challenge(r.game_id, v_other, r.challenge_id, r.id);
    end if;
  end loop;

  -- 4. First dare: schedule players who have no time yet.
  update public.game_players gp
  set next_challenge_at = coalesce(g.started_at, now()) + private.next_delay(g.frequency)
  from public.games g
  where g.id = gp.game_id and g.status = 'running' and g.frequency <> 'admin'
    and gp.is_playing and gp.next_challenge_at is null;

  -- 5. Players whose time has come and who have nothing waiting get a dare.
  for r in
    select gp.game_id, gp.user_id
    from public.game_players gp
    join public.games g on g.id = gp.game_id
    where g.status = 'running' and g.frequency <> 'admin' and gp.is_playing
      and gp.next_challenge_at <= now()
      and not private.has_active_challenge(gp.game_id, gp.user_id)
    for update of gp skip locked
  loop
    if private.send_challenge(r.game_id, r.user_id) is null then
      -- Nothing fits right now (e.g. no partner): try again in a few minutes.
      update public.game_players set next_challenge_at = now() + interval '5 minutes'
      where game_id = r.game_id and user_id = r.user_id;
    end if;
  end loop;

  -- 6. Notify.
  perform private.send_pushes();
end;
$$;

-- ---------------------------------------------------------------------------
-- What a player's screen shows
-- ---------------------------------------------------------------------------

-- Dare text in the player's language, with the partner's pseudo.
create function private.challenge_text(p_challenge_id bigint, p_target uuid, p_locale text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select replace(
    case when p_locale = 'fr' then c.text_fr else c.text_en end,
    '{target}',
    coalesce((select p.pseudo from public.profiles p where p.id = p_target), '?')
  )
  from public.challenges c where c.id = p_challenge_id
$$;

-- Lobby + game state in one call. Only the caller's own dare text is included
-- (and dares the caller is asked to confirm, once done).
create function public.get_game_state(p_game_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := private.require_profile();
  v_locale text;
  v_mine   public.game_challenges%rowtype;
  v_type   public.challenge_type;
  v_valid  boolean;
begin
  if not private.is_game_member(p_game_id) then
    if exists (select 1 from private.game_bans b where b.game_id = p_game_id and b.user_id = v_uid) then
      raise exception 'REMOVED_FROM_GAME' using errcode = '42501';
    end if;
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  select pp.locale into v_locale from public.profile_private pp where pp.user_id = v_uid;

  -- The caller's current dare (waiting, opened, accepted or waiting for confirmation).
  -- Once the game is over, only an accepted dare (last call) is still shown.
  select c.* into v_mine from public.game_challenges c
  join public.games g on g.id = c.game_id
  where c.game_id = p_game_id and c.player_id = v_uid
    and (c.status in ('accepted', 'awaiting_validation')
         or (g.status = 'running' and c.status in ('sent', 'opened')))
  order by (c.status = 'awaiting_validation'), c.sent_at desc
  limit 1;
  if v_mine.id is not null then
    select c.type, c.requires_validation into v_type, v_valid from public.challenges c where c.id = v_mine.challenge_id;
  end if;

  return (
    select jsonb_build_object(
      'me', v_uid,
      'server_time', now(),
      'game', jsonb_build_object(
        'id', g.id, 'code', g.code, 'admin_id', g.admin_id, 'status', g.status,
        'mode', g.mode, 'intensity', g.intensity, 'duration', g.duration,
        'frequency', g.frequency, 'admin_role', g.admin_role, 'max_players', g.max_players,
        'created_at', g.created_at, 'started_at', g.started_at, 'ends_at', g.ends_at,
        'last_call_until', case when g.status = 'finished' then g.closed_at + private.last_call() end
      ),
      'players', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', p.id, 'pseudo', p.pseudo, 'avatar_path', p.avatar_path,
                 'is_admin', gp.is_admin, 'is_playing', gp.is_playing, 'joined_at', gp.joined_at,
                 'joker_used', gp.joker_used,
                 'score', coalesce((select sum(c.points) from public.game_challenges c
                                    where c.game_id = g.id and c.player_id = gp.user_id), 0)
               ) order by gp.joined_at)
        from public.game_players gp
        join public.profiles p on p.id = gp.user_id
        where gp.game_id = g.id
      ), '[]'::jsonb),
      'my_challenge', case when v_mine.id is null then null else jsonb_build_object(
        'id', v_mine.id,
        'status', v_mine.status,
        'type', v_type,
        'requires_validation', v_valid or v_type = 'other_player',
        'sent_at', v_mine.sent_at,
        'open_deadline', v_mine.open_deadline,
        'opened_at', v_mine.opened_at,
        'answer_deadline', v_mine.answer_deadline,
        -- Revealed only once opened.
        'text', case when v_mine.status = 'sent' then null
                     else private.challenge_text(v_mine.challenge_id, v_mine.target_id, v_locale) end,
        'target', case when v_mine.target_id is null or v_mine.status = 'sent' then null else jsonb_build_object(
          'user_id', v_mine.target_id,
          'pseudo', (select p.pseudo from public.profiles p where p.id = v_mine.target_id)) end
      ) end,
      'to_validate', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', c.id,
                 'performer', (select p.pseudo from public.profiles p where p.id = c.player_id),
                 'text', private.challenge_text(c.challenge_id, c.target_id, v_locale),
                 'is_target', c.target_id = v_uid
               ) order by c.answered_at)
        from public.game_challenges c
        where c.game_id = g.id and c.status = 'awaiting_validation' and c.player_id <> v_uid
      ), '[]'::jsonb)
    )
    from public.games g
    where g.id = p_game_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Player actions
-- ---------------------------------------------------------------------------

-- Is the game still running (or, with p_last_call, finished less than 10 min ago)?
create function private.game_open_for(p_game_id uuid, p_last_call boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.games g
    where g.id = p_game_id
      and (g.status = 'running'
           or (p_last_call and g.status = 'finished' and g.closed_at > now() - private.last_call()))
  )
$$;

-- Locks the caller's dare (and checks it is theirs). p_last_call: also allowed
-- during the few minutes after the end of the game.
create function private.own_challenge(p_challenge_id uuid, p_uid uuid, p_last_call boolean default false)
returns public.game_challenges
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.game_challenges%rowtype;
begin
  select * into v_row from public.game_challenges c
  where c.id = p_challenge_id and c.player_id = p_uid
  for update;
  if v_row.id is null then
    raise exception 'CHALLENGE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.game_open_for(v_row.game_id, p_last_call) then
    raise exception 'GAME_NOT_RUNNING' using errcode = '55000';
  end if;
  return v_row;
end;
$$;

-- Reveal the dare: the 60-second answer timer starts now.
create function public.open_challenge(p_challenge_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
  v_row public.game_challenges%rowtype;
begin
  v_row := private.own_challenge(p_challenge_id, v_uid);
  if v_row.status = 'opened' then
    return 'opened';  -- already open (double tap): nothing changes
  end if;
  if v_row.status <> 'sent' then
    raise exception 'CHALLENGE_NOT_AVAILABLE' using errcode = '55000';
  end if;
  if v_row.open_deadline < now() then
    raise exception 'CHALLENGE_EXPIRED' using errcode = '55000';  -- the clock will zap it
  end if;
  update public.game_challenges
  set status = 'opened', opened_at = now(), answer_deadline = now() + private.answer_window()
  where id = p_challenge_id;
  return 'opened';
end;
$$;

-- Accept or decline within the 60 seconds. Returns the new status.
create function public.answer_challenge(p_challenge_id uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
  v_row public.game_challenges%rowtype;
begin
  v_row := private.own_challenge(p_challenge_id, v_uid);
  if v_row.status <> 'opened' then
    raise exception 'CHALLENGE_NOT_AVAILABLE' using errcode = '55000';
  end if;
  if p_accept is null then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  if p_accept and v_row.answer_deadline + private.answer_grace() >= now() then
    update public.game_challenges set status = 'accepted', answered_at = now() where id = p_challenge_id;
    return 'accepted';
  end if;
  -- Declined, or too late to accept: 0 point.
  update public.game_challenges
  set status = 'declined', answered_at = now(), resolved_at = now(), points = 0
  where id = p_challenge_id;
  return 'declined';
end;
$$;

-- Joker: once per game, swap the opened dare for another one (revealed at once).
create function public.use_joker(p_challenge_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
  v_row public.game_challenges%rowtype;
  v_new uuid;
begin
  v_row := private.own_challenge(p_challenge_id, v_uid);
  if v_row.status <> 'opened' then
    raise exception 'CHALLENGE_NOT_AVAILABLE' using errcode = '55000';
  end if;
  update public.game_players set joker_used = true
  where game_id = v_row.game_id and user_id = v_uid and not joker_used;
  if not found then
    raise exception 'JOKER_ALREADY_USED' using errcode = '55000';
  end if;
  update public.game_challenges set status = 'swapped', resolved_at = now() where id = p_challenge_id;
  v_new := private.send_challenge(v_row.game_id, v_uid, v_row.challenge_id, v_row.id, true);
  if v_new is null then
    raise exception 'NO_OTHER_CHALLENGE' using errcode = '55000';  -- rolls back: joker kept
  end if;
  return v_new;
end;
$$;

-- "Did you do it?" Alone: success (1) or failed (0.5). With another player:
-- "yes" waits for the partner or a witness to confirm.
create function public.report_challenge(p_challenge_id uuid, p_done boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_row  public.game_challenges%rowtype;
  v_need boolean;
begin
  v_row := private.own_challenge(p_challenge_id, v_uid, true);
  if v_row.status <> 'accepted' then
    raise exception 'CHALLENGE_NOT_AVAILABLE' using errcode = '55000';
  end if;
  if p_done is null then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  select c.requires_validation or c.type = 'other_player' into v_need
  from public.challenges c where c.id = v_row.challenge_id;

  if p_done and v_need then
    update public.game_challenges set status = 'awaiting_validation', answered_at = now() where id = p_challenge_id;
    return 'awaiting_validation';
  end if;
  update public.game_challenges
  set status = case when p_done then 'success'::public.challenge_status else 'failed'::public.challenge_status end,
      points = case when p_done then 1 else 0.5 end,
      resolved_at = now()
  where id = p_challenge_id;
  return case when p_done then 'success' else 'failed' end;
end;
$$;

-- The partner (or any other player, as a witness) confirms a dare with another player.
create function public.validate_challenge(p_challenge_id uuid, p_success boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
  v_row public.game_challenges%rowtype;
begin
  select * into v_row from public.game_challenges c where c.id = p_challenge_id for update;
  if v_row.id is null or not private.is_game_member(v_row.game_id) then
    raise exception 'CHALLENGE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_row.player_id = v_uid then
    raise exception 'CANNOT_VALIDATE_OWN' using errcode = '42501';
  end if;
  if not private.game_open_for(v_row.game_id, true) then
    raise exception 'GAME_NOT_RUNNING' using errcode = '55000';
  end if;
  if v_row.status <> 'awaiting_validation' then
    raise exception 'CHALLENGE_NOT_AVAILABLE' using errcode = '55000';
  end if;
  if p_success is null then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  update public.game_challenges
  set status = case when p_success then 'success'::public.challenge_status else 'failed'::public.challenge_status end,
      points = case when p_success then 1 else 0.5 end,
      validated_by = v_uid,
      resolved_at = now()
  where id = p_challenge_id;
  return case when p_success then 'success' else 'failed' end;
end;
$$;

-- The phone's Expo push token (called when notifications are allowed).
create function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
begin
  if p_token is null or p_token !~ '^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{10,200}\]$'
     or p_platform not in ('ios', 'android') then
    raise exception 'INVALID_PUSH_TOKEN' using errcode = '22023';
  end if;
  insert into private.push_tokens (token, user_id, platform)
  values (p_token, v_uid, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

-- Signing out on a phone: stop its notifications.
create function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
begin
  delete from private.push_tokens where token = p_token and user_id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Home screen: the current game, or else the last one that ended less than
-- 12 hours ago (so a player who was away still sees the results).
-- Replaces the milestone 2 version; its privileges are kept.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_active_game()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_game uuid := private.active_game_of(v_uid);
begin
  if v_game is null then
    select g.id into v_game
    from public.game_players gp
    join public.games g on g.id = gp.game_id
    where gp.user_id = v_uid and g.status = 'finished' and g.closed_at > now() - interval '12 hours'
    order by g.closed_at desc
    limit 1;
  end if;
  if v_game is null then
    return null;
  end if;
  return (
    select jsonb_build_object('game_id', g.id, 'status', g.status, 'is_admin', g.admin_id = v_uid)
    from public.games g where g.id = v_game
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.open_window(boolean),
  private.answer_window(),
  private.answer_grace(),
  private.last_call(),
  private.game_open_for(uuid, boolean),
  private.next_delay(public.challenge_frequency),
  private.has_active_challenge(uuid, uuid),
  private.pair_allowed(text[], public.game_mode, public.gender, public.gender),
  private.send_challenge(uuid, uuid, bigint, uuid, boolean),
  private.send_pushes(),
  private.game_tick(),
  private.challenge_text(bigint, uuid, text),
  private.own_challenge(uuid, uuid, boolean)
from public, anon, authenticated;

revoke all on function
  public.get_game_state(uuid),
  public.open_challenge(uuid),
  public.answer_challenge(uuid, boolean),
  public.use_joker(uuid),
  public.report_challenge(uuid, boolean),
  public.validate_challenge(uuid, boolean),
  public.register_push_token(text, text),
  public.unregister_push_token(text)
from public, anon;
grant execute on function
  public.get_game_state(uuid),
  public.open_challenge(uuid),
  public.answer_challenge(uuid, boolean),
  public.use_joker(uuid),
  public.report_challenge(uuid, boolean),
  public.validate_challenge(uuid, boolean),
  public.register_push_token(text, text),
  public.unregister_push_token(text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Starter dares: Chill mode (free plan). Milestone 5 adds every mode.
-- Rules: fun, never sexual, no alcohol, no danger, nothing illegal, nothing in
-- risky public places.
-- ---------------------------------------------------------------------------
insert into public.challenges (mode, intensity, type, text_en, text_fr, requires_validation, tags) values
  ('chill', 1, 'self', 'Do your best robot dance for 10 seconds.', 'Fais ta meilleure danse du robot pendant 10 secondes.', false, '{dance}'),
  ('chill', 1, 'self', 'Tell a joke. If nobody laughs, tell another one.', 'Raconte une blague. Si personne ne rit, raconte-en une autre.', false, '{laugh}'),
  ('chill', 1, 'self', 'Imitate an animal until someone guesses which one.', 'Imite un animal jusqu''à ce que quelqu''un devine lequel.', false, '{imitate}'),
  ('chill', 1, 'other_player', 'Give {target} a sincere compliment.', 'Fais un compliment sincère à {target}.', true, '{kind}'),
  ('chill', 1, 'other_player', 'Invent a secret handshake with {target} and show it to the group.', 'Invente une poignée de main secrète avec {target} et montrez-la au groupe.', true, '{fun}'),
  ('chill', 1, 'self', 'Strike a superhero pose and hold it for 20 seconds.', 'Prends une pose de super-héros et tiens-la 20 secondes.', false, '{pose}'),
  ('chill', 2, 'self', 'Talk with a fake accent for the next 3 minutes.', 'Parle avec un faux accent pendant 3 minutes.', false, '{voice}'),
  ('chill', 2, 'other_player', 'Make {target} laugh in less than one minute.', 'Fais rire {target} en moins d''une minute.', true, '{laugh}'),
  ('chill', 2, 'self', 'Describe your day like a nature documentary narrator.', 'Raconte ta journée comme un narrateur de documentaire animalier.', false, '{voice}'),
  ('chill', 2, 'other_player', 'Swap an accessory (hat, scarf, watch…) with {target} for 10 minutes.', 'Échange un accessoire (bonnet, écharpe, montre…) avec {target} pendant 10 minutes.', true, '{fun}'),
  ('chill', 2, 'self', 'Act out an emoji chosen by the group until someone guesses it.', 'Mime un emoji choisi par le groupe jusqu''à ce que quelqu''un le devine.', false, '{mime}'),
  ('chill', 3, 'other_player', 'Write a short poem about {target} and read it out loud.', 'Écris un petit poème sur {target} et lis-le à voix haute.', true, '{creative}'),
  ('chill', 3, 'self', 'Tell the group your most embarrassing (harmless) story in 30 seconds.', 'Raconte au groupe ton histoire la plus gênante (et sans gravité) en 30 secondes.', false, '{story}'),
  ('chill', 3, 'other_player', 'Interview {target} for 20 seconds as if they were a famous star.', 'Interviewe {target} pendant 20 secondes comme si c''était une star.', true, '{fun}'),
  ('chill', 3, 'self', 'Sing a few lines of any song in an opera voice.', 'Chante quelques mots de n''importe quelle chanson avec une voix d''opéra.', false, '{voice}');

-- ---------------------------------------------------------------------------
-- Every minute: the game clock (needs pg_cron) and pg_net for the pushes.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_net with schema extensions;
    exception when others then
      raise warning 'Could not enable pg_net (%): enable it in Database > Extensions, or pushes are not sent.', sqlerrm;
    end;
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('buzzdare-game-tick', '* * * * *', 'select private.game_tick()');
    exception when others then
      raise warning 'Could not schedule the game clock (%). Run: select cron.schedule(''buzzdare-game-tick'', ''* * * * *'', ''select private.game_tick()'');', sqlerrm;
    end;
  else
    raise notice 'pg_cron is not enabled here: the game clock is not scheduled.';
  end if;
end;
$$;
