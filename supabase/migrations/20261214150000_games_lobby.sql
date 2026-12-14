-- =============================================================================
-- Buzzdare — Milestone 2: games (groups), 4-digit join codes, realtime lobby.
--
-- Same security model as milestone 1:
--   * RLS on every table; the app reads what policies allow and never writes
--     directly: every write is a SECURITY DEFINER RPC that checks the caller.
--   * Every RPC requires a profile (private.has_profile): that is the only
--     server-side proof that the 18+ check happened.
--   * Plans (free / standard / premium) are enforced HERE, not only in the app.
--     Until milestone 4 (RevenueCat), everyone is on "free" unless a tester is
--     granted a plan by hand in private.user_plans (see README).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.game_mode as enum ('chill', 'party', 'move', 'sneaky', 'duel', 'extreme', 'couple');
create type public.game_status as enum ('lobby', 'running', 'finished', 'cancelled');
create type public.game_duration as enum ('1h', '2h', '3h', 'full_day', 'weekend');
-- 5_10 = every 5-10 min, 0_30 = every 0-30 min, 30_60 = every 30-60 min, admin = the admin decides.
create type public.challenge_frequency as enum ('5_10', '0_30', '30_60', 'admin');
-- plays = admin plays like everyone; plays_and_sends = plays and may send extra
-- challenges; controls = runs the game and does not play (premium).
create type public.admin_role as enum ('plays', 'plays_and_sends', 'controls');
-- Order matters: free < standard < premium (compared with < and >).
create type public.plan_tier as enum ('free', 'standard', 'premium');

-- ---------------------------------------------------------------------------
-- PLAN RULES — the easy-to-change constants. Change them here (new migration);
-- the app mirrors them in src/lib/plans.ts for display only.
-- ---------------------------------------------------------------------------

-- Lowest plan that allows a set of options.
--   free:     Chill, intensity 1, 1 hour (and at most 4 participants, below)
--   standard: + Party, Move, Sneaky, Duel, intensity 1-3, 2h and 3h
--   premium:  + Extreme, Couple, full day, weekend, "admin decides" frequency,
--               "admin controls everything" role
create function private.required_tier(
  p_mode public.game_mode,
  p_intensity smallint,
  p_duration public.game_duration,
  p_frequency public.challenge_frequency,
  p_admin_role public.admin_role
)
returns public.plan_tier
language sql
immutable
set search_path = ''
as $$
  select case
    when p_mode in ('extreme', 'couple')
      or p_duration in ('full_day', 'weekend')
      or p_frequency = 'admin'
      or p_admin_role = 'controls' then 'premium'::public.plan_tier
    when p_mode <> 'chill'
      or p_intensity > 1
      or p_duration <> '1h' then 'standard'::public.plan_tier
    else 'free'::public.plan_tier
  end
$$;

-- Maximum participants, the admin included (even when the admin does not play).
create function private.max_players(p_tier public.plan_tier, p_mode public.game_mode)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select (case
    when p_mode = 'couple' then 2   -- Couple: exactly 2
    when p_tier = 'free' then 4     -- free plan
    else 10                         -- standard and premium
  end)::smallint
$$;

create function private.min_players()
returns smallint language sql immutable set search_path = '' as $$ select 2::smallint $$;

-- How long a game lasts once started. "Full day" and "weekend" are assumptions
-- (12 h and 48 h); the per-player pause of weekend games comes later.
create function private.duration_interval(p_duration public.game_duration)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_duration
    when '1h' then interval '1 hour'
    when '2h' then interval '2 hours'
    when '3h' then interval '3 hours'
    when 'full_day' then interval '12 hours'
    when 'weekend' then interval '48 hours'
  end
$$;

-- Wrong join codes allowed per player before a pause (10 per 15 minutes).
create function private.join_max_failures()
returns integer language sql immutable set search_path = '' as $$ select 10 $$;
create function private.join_window()
returns interval language sql immutable set search_path = '' as $$ select interval '15 minutes' $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Paid plans. Milestone 4 fills it from RevenueCat; until then a tester can be
-- granted a plan by hand (SQL editor). No row = free. Server-only.
create table private.user_plans (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  tier       public.plan_tier not null check (tier <> 'free'),
  source     text not null default 'manual' check (source in ('manual', 'revenuecat')),
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);
comment on table private.user_plans is 'Active paid plan per user (no row = free). Written by the server only.';

create table public.games (
  id          uuid primary key default gen_random_uuid(),
  code        text not null check (code ~ '^[0-9]{4}$'),
  admin_id    uuid not null references public.profiles (id) on delete cascade,
  status      public.game_status not null default 'lobby',
  mode        public.game_mode not null,
  intensity   smallint not null check (intensity between 1 and 3),
  duration    public.game_duration not null,
  frequency   public.challenge_frequency not null,
  admin_role  public.admin_role not null,
  max_players smallint not null check (max_players between 2 and 10),
  created_at  timestamptz not null default now(),
  started_at  timestamptz,
  ends_at     timestamptz,
  closed_at   timestamptz,
  updated_at  timestamptz not null default now(),
  constraint games_couple_admin_plays check (mode <> 'couple' or admin_role <> 'controls')
);
comment on table public.games is 'A game (group). The 4-digit code is unique among games in the lobby or running.';

-- A code can be reused once its game is finished or cancelled.
create unique index games_active_code on public.games (code) where status in ('lobby', 'running');
create index games_admin_id on public.games (admin_id);
create index games_status_created on public.games (status, created_at);

create table public.game_players (
  game_id    uuid not null references public.games (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  is_admin   boolean not null default false,
  is_playing boolean not null default true,
  joined_at  timestamptz not null default now(),
  primary key (game_id, user_id)
);
comment on table public.game_players is 'Participants of a game, the admin included.';
create index game_players_user_id on public.game_players (user_id);

-- Players removed by the admin cannot come back into that game.
create table private.game_bans (
  game_id    uuid not null references public.games (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (game_id, user_id)
);

-- Join attempts, kept 1 day, to slow down code guessing.
create table private.join_attempts (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  attempted_at timestamptz not null default now(),
  succeeded    boolean not null
);
create index join_attempts_user_time on private.join_attempts (user_id, attempted_at desc);

create trigger games_set_updated_at
  before update on public.games
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Helpers (private schema: not callable through the Data API)
-- ---------------------------------------------------------------------------

create function private.plan_of(uid uuid)
returns public.plan_tier
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.tier from private.user_plans p
     where p.user_id = uid and (p.expires_at is null or p.expires_at > now())),
    'free'::public.plan_tier
  )
$$;

create function private.is_game_member(p_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_players gp
    where gp.game_id = p_game_id and gp.user_id = (select auth.uid())
  )
$$;

-- Realtime topics are "game:<game id>". True when the caller plays in that game.
create function private.is_game_topic_member(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_topic is null or p_topic !~ '^game:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.is_game_member(substr(p_topic, 6)::uuid);
end;
$$;

-- The game (lobby or running) a user is in, if any. A user is in at most one.
create function private.active_game_of(uid uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id
  from public.game_players gp
  join public.games g on g.id = gp.game_id
  where gp.user_id = uid and g.status in ('lobby', 'running')
  order by gp.joined_at desc
  limit 1
$$;

-- Serialises a user's create/join calls (one active game per user).
create function private.lock_user(uid uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('buzzdare:user:' || uid::text, 0))
$$;

-- Random 4-digit code, not used by any game in the lobby or running.
create function private.new_join_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  for i in 1..50 loop
    -- gen_random_uuid() uses a cryptographic random source; its first 8 hex digits are random.
    v_code := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 10000)::text, 4, '0');
    if not exists (
      select 1 from public.games g where g.code = v_code and g.status in ('lobby', 'running')
    ) then
      return v_code;
    end if;
  end loop;
  raise exception 'NO_CODE_AVAILABLE' using errcode = '53000';
end;
$$;

create function private.require_profile()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if not private.has_profile(v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

-- Players of the same game see each other's pseudo and photo (never the gender,
-- which stays in profile_private). Finished games stay visible 30 days (results).
-- A new function (rather than replacing private.can_see_profile in place); the
-- two policies that decide profile and photo visibility are switched to it.
create function private.is_profile_visible(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target is not null and (
    target = (select auth.uid())
    or exists (
      select 1
      from public.game_players me
      join public.game_players other on other.game_id = me.game_id
      join public.games g on g.id = me.game_id
      where me.user_id = (select auth.uid())
        and other.user_id = target
        and (g.status in ('lobby', 'running')
             or (g.status = 'finished' and g.closed_at > now() - interval '30 days'))
    )
  )
$$;
revoke all on function private.is_profile_visible(uuid) from public, anon, authenticated;
grant execute on function private.is_profile_visible(uuid) to authenticated;

alter policy "profiles: readable when visible"
  on public.profiles
  using (private.is_profile_visible(id));

alter policy "avatars: readable when profile visible"
  on storage.objects
  using (
    bucket_id = 'avatars'
    and private.is_profile_visible(private.avatar_path_owner(name))
  );

-- ---------------------------------------------------------------------------
-- Realtime: every change to a game or its players sends a tiny message on the
-- private channel "game:<id>". It carries no personal data: the app reloads the
-- lobby with get_lobby(), which checks membership. Only players of the game may
-- receive it (policy on realtime.messages below).
-- ---------------------------------------------------------------------------
create function private.broadcast_game_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game uuid;
  v_kind text;
begin
  if tg_table_name = 'games' then
    v_game := coalesce(new.id, old.id);
    v_kind := 'game';
  else
    v_game := coalesce(new.game_id, old.game_id);
    v_kind := 'players';
  end if;
  begin
    perform realtime.send(
      jsonb_build_object('kind', v_kind),
      'lobby_changed',
      'game:' || v_game::text,
      true
    );
  exception when others then
    -- Never block a game action because of Realtime: the app also refreshes on its own.
    raise warning 'Lobby broadcast failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger games_broadcast
  after insert or update or delete on public.games
  for each row execute function private.broadcast_game_change();

create trigger game_players_broadcast
  after insert or update or delete on public.game_players
  for each row execute function private.broadcast_game_change();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table private.user_plans enable row level security;
alter table private.game_bans enable row level security;
alter table private.join_attempts enable row level security;

create policy "games: readable by their players"
  on public.games for select
  to authenticated
  using (private.is_game_member(id));

create policy "game_players: readable by players of the same game"
  on public.game_players for select
  to authenticated
  using (private.is_game_member(game_id));

-- No write policies: writes only go through the RPCs below.
revoke all on public.games, public.game_players from anon, authenticated;
grant select on public.games, public.game_players to authenticated;
revoke all on private.user_plans, private.game_bans, private.join_attempts from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPCs called by the app (errors are stable CODES the app translates)
-- ---------------------------------------------------------------------------

-- The caller's plan, so the app can show which options are unlocked.
create function public.get_my_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_tier public.plan_tier := private.plan_of(v_uid);
begin
  return jsonb_build_object('tier', v_tier, 'max_players', private.max_players(v_tier, 'chill'));
end;
$$;

-- Create a game in the lobby; the caller becomes its admin. Returns the game id.
create function public.create_game(
  p_mode public.game_mode,
  p_intensity smallint,
  p_duration public.game_duration,
  p_frequency public.challenge_frequency,
  p_admin_role public.admin_role
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := private.require_profile();
  v_tier     public.plan_tier;
  v_required public.plan_tier;
  v_id       uuid;
  v_tries    integer := 0;
begin
  if p_mode is null or p_intensity is null or p_duration is null
     or p_frequency is null or p_admin_role is null
     or p_intensity not between 1 and 3
     or (p_mode = 'couple' and p_admin_role = 'controls') then
    raise exception 'INVALID_GAME_OPTIONS' using errcode = '22023';
  end if;

  perform private.lock_user(v_uid);
  if private.active_game_of(v_uid) is not null then
    raise exception 'ALREADY_IN_GAME' using errcode = '55000';
  end if;

  v_tier := private.plan_of(v_uid);
  v_required := private.required_tier(p_mode, p_intensity, p_duration, p_frequency, p_admin_role);
  if v_required > v_tier then
    raise exception '%', 'PLAN_REQUIRED_' || upper(v_required::text) using errcode = '42501';
  end if;

  loop
    begin
      insert into public.games (code, admin_id, mode, intensity, duration, frequency, admin_role, max_players)
      values (private.new_join_code(), v_uid, p_mode, p_intensity, p_duration, p_frequency, p_admin_role,
              private.max_players(v_tier, p_mode))
      returning id into v_id;
      exit;
    exception when unique_violation then
      -- Another game took the same code at the same moment: draw again.
      v_tries := v_tries + 1;
      if v_tries >= 5 then
        raise exception 'NO_CODE_AVAILABLE' using errcode = '53000';
      end if;
    end;
  end loop;

  insert into public.game_players (game_id, user_id, is_admin, is_playing)
  values (v_id, v_uid, true, p_admin_role <> 'controls');

  return v_id;
end;
$$;

-- Join with a 4-digit code. Never raises for a wrong code, so the attempt is
-- recorded (an exception would roll it back). Returns
--   { status: joined | already_member | in_other_game | not_found | removed
--             | started | full | too_many_attempts,
--     game_id?, retry_after_seconds? }
create function public.join_game(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := private.require_profile();
  v_code     text := btrim(coalesce(p_code, ''));
  v_current  uuid;
  v_game     public.games%rowtype;
  v_failures integer;
  v_oldest   timestamptz;
  v_count    integer;
begin
  perform private.lock_user(v_uid);

  v_current := private.active_game_of(v_uid);
  if v_current is not null then
    if exists (select 1 from public.games g where g.id = v_current and g.code = v_code) then
      return jsonb_build_object('status', 'already_member', 'game_id', v_current);
    end if;
    return jsonb_build_object('status', 'in_other_game', 'game_id', v_current);
  end if;

  select count(*), min(a.attempted_at) into v_failures, v_oldest
  from private.join_attempts a
  where a.user_id = v_uid and not a.succeeded and a.attempted_at > now() - private.join_window();
  if v_failures >= private.join_max_failures() then
    return jsonb_build_object(
      'status', 'too_many_attempts',
      'retry_after_seconds', greatest(1, ceil(extract(epoch from (v_oldest + private.join_window() - now())))::integer)
    );
  end if;

  if v_code ~ '^[0-9]{4}$' then
    -- Lock the game row so two people cannot take the last seat at once.
    select * into v_game from public.games g
    where g.code = v_code and g.status in ('lobby', 'running')
    for update;
  end if;

  if v_game.id is null then
    insert into private.join_attempts (user_id, succeeded) values (v_uid, false);
    return jsonb_build_object('status', 'not_found');
  end if;

  if exists (select 1 from private.game_bans b where b.game_id = v_game.id and b.user_id = v_uid) then
    insert into private.join_attempts (user_id, succeeded) values (v_uid, false);
    return jsonb_build_object('status', 'removed');
  end if;

  if v_game.status <> 'lobby' then
    insert into private.join_attempts (user_id, succeeded) values (v_uid, false);
    return jsonb_build_object('status', 'started');
  end if;

  select count(*) into v_count from public.game_players gp where gp.game_id = v_game.id;
  if v_count >= v_game.max_players then
    insert into private.join_attempts (user_id, succeeded) values (v_uid, false);
    return jsonb_build_object('status', 'full', 'max_players', v_game.max_players);
  end if;

  insert into public.game_players (game_id, user_id, is_admin, is_playing)
  values (v_game.id, v_uid, false, true);
  insert into private.join_attempts (user_id, succeeded) values (v_uid, true);

  return jsonb_build_object('status', 'joined', 'game_id', v_game.id);
end;
$$;

-- Everything the lobby screen shows, in one call. Players only.
create function public.get_lobby(p_game_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
begin
  if not private.is_game_member(p_game_id) then
    if exists (select 1 from private.game_bans b where b.game_id = p_game_id and b.user_id = v_uid) then
      raise exception 'REMOVED_FROM_GAME' using errcode = '42501';
    end if;
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'me', v_uid,
      'game', jsonb_build_object(
        'id', g.id, 'code', g.code, 'admin_id', g.admin_id, 'status', g.status,
        'mode', g.mode, 'intensity', g.intensity, 'duration', g.duration,
        'frequency', g.frequency, 'admin_role', g.admin_role, 'max_players', g.max_players,
        'created_at', g.created_at, 'started_at', g.started_at, 'ends_at', g.ends_at
      ),
      'players', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', p.id, 'pseudo', p.pseudo, 'avatar_path', p.avatar_path,
                 'is_admin', gp.is_admin, 'is_playing', gp.is_playing, 'joined_at', gp.joined_at
               ) order by gp.joined_at)
        from public.game_players gp
        join public.profiles p on p.id = gp.user_id
        where gp.game_id = g.id
      ), '[]'::jsonb)
    )
    from public.games g
    where g.id = p_game_id
  );
end;
$$;

-- The caller's game in the lobby or running, or null.
create function public.get_my_active_game()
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
    return null;
  end if;
  return (
    select jsonb_build_object('game_id', g.id, 'status', g.status, 'is_admin', g.admin_id = v_uid)
    from public.games g where g.id = v_game
  );
end;
$$;

-- Admin only. Returns when the game ends.
create function public.start_game(p_game_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := private.require_profile();
  v_game  public.games%rowtype;
  v_tier  public.plan_tier;
  v_count integer;
  v_ends  timestamptz;
begin
  select * into v_game from public.games g where g.id = p_game_id for update;
  if v_game.id is null or v_game.admin_id <> v_uid then
    raise exception 'NOT_GAME_ADMIN' using errcode = '42501';
  end if;
  if v_game.status <> 'lobby' then
    raise exception 'GAME_NOT_IN_LOBBY' using errcode = '55000';
  end if;

  -- The plan is checked again: it may have ended since the game was created.
  v_tier := private.plan_of(v_uid);
  if private.required_tier(v_game.mode, v_game.intensity, v_game.duration, v_game.frequency, v_game.admin_role) > v_tier then
    raise exception '%', 'PLAN_REQUIRED_' || upper(private.required_tier(
      v_game.mode, v_game.intensity, v_game.duration, v_game.frequency, v_game.admin_role)::text)
      using errcode = '42501';
  end if;

  select count(*) into v_count from public.game_players gp where gp.game_id = p_game_id;
  if v_count < private.min_players() then
    raise exception 'NOT_ENOUGH_PLAYERS' using errcode = '55000';
  end if;
  if v_game.mode = 'couple' and v_count <> 2 then
    raise exception 'COUPLE_NEEDS_TWO' using errcode = '55000';
  end if;
  if v_count > least(v_game.max_players, private.max_players(v_tier, v_game.mode)) then
    raise exception 'TOO_MANY_PLAYERS' using errcode = '55000';
  end if;

  v_ends := now() + private.duration_interval(v_game.duration);
  update public.games
  set status = 'running', started_at = now(), ends_at = v_ends
  where id = p_game_id;
  return v_ends;
end;
$$;

-- Admin only: cancels a game in the lobby, or ends a running one.
-- Returns the new status ('cancelled' or 'finished').
create function public.cancel_game(p_game_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := private.require_profile();
  v_game   public.games%rowtype;
  v_status public.game_status;
begin
  select * into v_game from public.games g where g.id = p_game_id for update;
  if v_game.id is null or v_game.admin_id <> v_uid then
    raise exception 'NOT_GAME_ADMIN' using errcode = '42501';
  end if;
  if v_game.status not in ('lobby', 'running') then
    return v_game.status::text;   -- already closed: nothing to do
  end if;
  v_status := case when v_game.status = 'lobby' then 'cancelled' else 'finished' end;
  update public.games set status = v_status, closed_at = now() where id = p_game_id;
  return v_status::text;
end;
$$;

-- A player (not the admin) leaves. The admin cancels instead.
create function public.leave_game(p_game_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
begin
  if exists (select 1 from public.games g where g.id = p_game_id and g.admin_id = v_uid) then
    raise exception 'ADMIN_MUST_CANCEL' using errcode = '55000';
  end if;
  delete from public.game_players gp where gp.game_id = p_game_id and gp.user_id = v_uid;
  if not found then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  return 'left';
end;
$$;

-- Admin only, in the lobby: removes a player, who cannot join this game again.
create function public.remove_player(p_game_id uuid, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_game public.games%rowtype;
begin
  select * into v_game from public.games g where g.id = p_game_id for update;
  if v_game.id is null or v_game.admin_id <> v_uid then
    raise exception 'NOT_GAME_ADMIN' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = v_uid then
    raise exception 'CANNOT_REMOVE_SELF' using errcode = '22023';
  end if;
  if v_game.status <> 'lobby' then
    raise exception 'GAME_NOT_IN_LOBBY' using errcode = '55000';
  end if;
  delete from public.game_players gp where gp.game_id = p_game_id and gp.user_id = p_user_id;
  if not found then
    return 'not_member';
  end if;
  insert into private.game_bans (game_id, user_id) values (p_game_id, p_user_id)
  on conflict do nothing;
  return 'removed';
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.required_tier(public.game_mode, smallint, public.game_duration, public.challenge_frequency, public.admin_role),
  private.max_players(public.plan_tier, public.game_mode),
  private.min_players(),
  private.duration_interval(public.game_duration),
  private.join_max_failures(),
  private.join_window(),
  private.plan_of(uuid),
  private.is_game_member(uuid),
  private.is_game_topic_member(text),
  private.active_game_of(uuid),
  private.lock_user(uuid),
  private.new_join_code(),
  private.require_profile(),
  private.broadcast_game_change()
from public, anon, authenticated;
-- Used by RLS policies (tables and realtime.messages).
grant execute on function private.is_game_member(uuid) to authenticated;
grant execute on function private.is_game_topic_member(text) to authenticated;

revoke all on function
  public.get_my_plan(),
  public.create_game(public.game_mode, smallint, public.game_duration, public.challenge_frequency, public.admin_role),
  public.join_game(text),
  public.get_lobby(uuid),
  public.get_my_active_game(),
  public.start_game(uuid),
  public.cancel_game(uuid),
  public.leave_game(uuid),
  public.remove_player(uuid, uuid)
from public, anon;
grant execute on function
  public.get_my_plan(),
  public.create_game(public.game_mode, smallint, public.game_duration, public.challenge_frequency, public.admin_role),
  public.join_game(text),
  public.get_lobby(uuid),
  public.get_my_active_game(),
  public.start_game(uuid),
  public.cancel_game(uuid),
  public.leave_game(uuid),
  public.remove_player(uuid, uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime authorization: only players of a game receive "game:<id>" messages.
-- (Supabase locks the realtime schema, but policies on realtime.messages are
-- allowed. If this fails, create the same policy in Dashboard > Realtime >
-- Policies; the lobby still works without it, just with slower refreshes.)
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'No realtime schema here: lobby broadcasts are disabled.';
    return;
  end if;
  begin
    execute $policy$
      create policy "buzzdare: players receive their game's messages"
        on realtime.messages for select
        to authenticated
        using (
          realtime.messages.extension = 'broadcast'
          and (select private.is_game_topic_member((select realtime.topic())))
        )
    $policy$;
  exception when others then
    raise warning 'Could not create the Realtime policy (%). See README, "Realtime".', sqlerrm;
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Housekeeping, every hour (Supabase Cron):
--   * lobbies never started after 12 h are cancelled (frees their code);
--   * running games past their end are finished (milestone 3 will do it live);
--   * join attempts older than 1 day are deleted;
--   * finished/cancelled games are deleted after 30 days (data minimisation).
-- ---------------------------------------------------------------------------
create function private.cleanup_games()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.games set status = 'cancelled', closed_at = now()
  where status = 'lobby' and created_at < now() - interval '12 hours';

  update public.games set status = 'finished', closed_at = now()
  where status = 'running' and ends_at < now();

  delete from private.join_attempts where attempted_at < now() - interval '1 day';

  delete from public.games
  where status in ('finished', 'cancelled') and closed_at < now() - interval '30 days';
end;
$$;
revoke all on function private.cleanup_games() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('buzzdare-cleanup-games', '7 * * * *', 'select private.cleanup_games()');
    exception when others then
      raise warning 'Could not schedule the hourly game cleanup (%). Run: select cron.schedule(''buzzdare-cleanup-games'', ''7 * * * *'', ''select private.cleanup_games()'');', sqlerrm;
    end;
  else
    raise notice 'pg_cron is not enabled here: the hourly game cleanup is not scheduled.';
  end if;
end;
$$;
