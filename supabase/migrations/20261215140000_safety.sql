-- =============================================================================
-- Buzzdare — milestone 7: safety (report and block, moderation of written dares)
--
--   * Report a player of a game you are in (or were in), or a dare the admin
--     wrote for you. Reasons: inappropriate, harassment, dangerous, spam, other.
--     Reporting a written dare that is not finished cancels it (no points).
--     Reports are kept in private.reports for the developer to review
--     (Supabase → Table Editor → schema "private" → reports).
--   * Block a player: you never play together again (neither of you can join a
--     game where the other one is), you are never paired in a dare, and the
--     admin cannot buzz a player who blocked them (or whom they blocked).
--     Unblock from Settings.
--   * Moderation: an admin whose written dares were reported by 3 different
--     players in 30 days cannot write dares any more (surprise dares still work).
-- =============================================================================

create type public.report_reason as enum ('inappropriate', 'harassment', 'dangerous', 'spam', 'other');

create table private.reports (
  id               bigint generated always as identity primary key,
  reporter_id      uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete cascade,
  game_id          uuid references public.games (id) on delete set null,
  challenge_id     uuid references public.game_challenges (id) on delete set null,
  dare_text        text,
  reason           public.report_reason not null,
  note             text check (note is null or char_length(note) <= 300),
  created_at       timestamptz not null default now(),
  reviewed_at      timestamptz,
  constraint reports_not_self check (reporter_id is distinct from reported_user_id)
);
comment on table private.reports is 'Reports of players and of dares written by an admin. Review them regularly (reviewed_at).';
-- One report per player and game, one per written dare.
create unique index reports_one_per_player_game on private.reports (reporter_id, reported_user_id, game_id)
  where challenge_id is null;
create unique index reports_one_per_dare on private.reports (reporter_id, challenge_id)
  where challenge_id is not null;
create index reports_reported_user on private.reports (reported_user_id, created_at);
create index reports_to_review on private.reports (created_at) where reviewed_at is null;
alter table private.reports enable row level security;

create table private.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked on private.blocks (blocked_id);
alter table private.blocks enable row level security;

-- One of the two blocked the other.
create function private.is_blocked_pair(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.blocks b
                 where (b.blocker_id = p_a and b.blocked_id = p_b)
                    or (b.blocker_id = p_b and b.blocked_id = p_a))
$$;

-- Written dares reported by 3 different players in 30 days: no more writing.
create function private.writing_suspended(p_admin uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct r.reporter_id) >= 3
  from private.reports r
  where r.reported_user_id = p_admin and r.dare_text is not null
    and r.created_at > now() - interval '30 days'
$$;

-- ---------------------------------------------------------------------------
-- Guards that hold whatever the path (join, create, the admin's dares)
-- ---------------------------------------------------------------------------
create function private.guard_game_player()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.game_players gp
             where gp.game_id = new.game_id and gp.user_id <> new.user_id
               and private.is_blocked_pair(gp.user_id, new.user_id)) then
    raise exception 'GAME_NOT_AVAILABLE' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger game_players_no_blocked_pair
  before insert on public.game_players
  for each row execute function private.guard_game_player();

create function private.guard_admin_dare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sent_by is not null and new.sent_by <> new.player_id
     and private.is_blocked_pair(new.sent_by, new.player_id) then
    raise exception 'PLAYER_NOT_AVAILABLE' using errcode = '55000';
  end if;
  if new.custom_text is not null and private.writing_suspended(new.sent_by) then
    raise exception 'WRITING_SUSPENDED' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger game_challenges_admin_guard
  before insert or update of sent_by on public.game_challenges
  for each row execute function private.guard_admin_dare();

-- ---------------------------------------------------------------------------
-- Dares between players: never between a blocked pair (replaces milestone 6)
-- ---------------------------------------------------------------------------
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
  v_duel   boolean;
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
    v_duel := v_game.mode = 'duel' and v_pick.type = 'other_player';
    if v_pick.type = 'other_player' then
      -- Another player of the game, playing and not paused, who fits the pair rule.
      -- A duel goes to both: the opponent must have no dare waiting either.
      select gp.user_id into v_target
      from public.game_players gp
      join public.profile_private tp on tp.user_id = gp.user_id
      where gp.game_id = p_game_id and gp.is_playing and gp.paused_at is null and gp.user_id <> p_player
        and private.pair_allowed(v_pick.allowed_gender_pairs, v_game.mode,
                                 coalesce(v_gender, 'unspecified'), tp.gender)
        and not (v_duel and private.has_active_challenge(p_game_id, gp.user_id))
        -- Never pair two players when one has blocked the other (milestone 7).
        and not private.is_blocked_pair(p_player, gp.user_id)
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

    if v_duel then
      -- The opponent gets the same duel, and is buzzed too.
      update public.game_challenges set duel_id = v_id where id = v_id;
      insert into public.game_challenges (game_id, player_id, target_id, challenge_id, status, open_deadline, duel_id)
      values (p_game_id, v_target, p_player, v_pick.id, 'sent', now() + private.open_window(true), v_id);
      update public.game_players
      set next_challenge_at = now() + coalesce(private.next_delay(v_game.frequency), interval '1 day')
      where game_id = p_game_id and user_id = v_target;
    end if;

    update public.game_players
    set next_challenge_at = now() + coalesce(private.next_delay(v_game.frequency), interval '1 day')
    where game_id = p_game_id and user_id = p_player;
    return v_id;
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------

-- Report a player who is (or was) in one of your games.
create function public.report_player(p_game_id uuid, p_user uuid, p_reason public.report_reason,
                                     p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_note text := nullif(btrim(p_note), '');
begin
  if p_reason is null or p_user is null or p_user = v_uid
     or (v_note is not null and char_length(v_note) > 300) then
    raise exception 'INVALID_REPORT' using errcode = '22023';
  end if;
  if not exists (select 1 from public.game_players a join public.game_players b on b.game_id = a.game_id
                 where a.game_id = p_game_id and a.user_id = v_uid and b.user_id = p_user) then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  insert into private.reports (reporter_id, reported_user_id, game_id, reason, note)
  values (v_uid, p_user, p_game_id, p_reason, v_note)
  on conflict (reporter_id, reported_user_id, game_id) where challenge_id is null do nothing;
end;
$$;

-- Report a dare the admin wrote for you. If it is not finished, it is cancelled.
create function public.report_written_dare(p_challenge_id uuid, p_reason public.report_reason,
                                           p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_dare public.game_challenges%rowtype;
  v_note text := nullif(btrim(p_note), '');
begin
  if p_reason is null or (v_note is not null and char_length(v_note) > 300) then
    raise exception 'INVALID_REPORT' using errcode = '22023';
  end if;
  select * into v_dare from public.game_challenges c where c.id = p_challenge_id for update;
  if v_dare.id is null or v_dare.custom_text is null
     or v_uid not in (v_dare.player_id, coalesce(v_dare.target_id, v_dare.player_id)) then
    raise exception 'CHALLENGE_NOT_FOUND' using errcode = '22023';
  end if;
  insert into private.reports (reporter_id, reported_user_id, game_id, challenge_id, dare_text, reason, note)
  values (v_uid, v_dare.sent_by, v_dare.game_id, v_dare.id, v_dare.custom_text, p_reason, v_note)
  on conflict (reporter_id, challenge_id) where challenge_id is not null do nothing;
  if v_dare.status in ('sent', 'opened', 'accepted', 'awaiting_validation') then
    update public.game_challenges set status = 'cancelled', points = 0, resolved_at = now()
    where id = v_dare.id;
  end if;
end;
$$;

-- Block a player (from a game you share or shared). Returns nothing.
create function public.block_player(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
begin
  if p_user is null or p_user = v_uid then
    raise exception 'INVALID_REPORT' using errcode = '22023';
  end if;
  if not exists (select 1 from public.game_players a join public.game_players b on b.game_id = a.game_id
                 where a.user_id = v_uid and b.user_id = p_user) then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  insert into private.blocks (blocker_id, blocked_id) values (v_uid, p_user)
  on conflict do nothing;
end;
$$;

create function public.unblock_player(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
begin
  delete from private.blocks where blocker_id = v_uid and blocked_id = p_user;
end;
$$;

-- The players I blocked (pseudo and photo, for Settings).
create function public.get_my_blocks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', p.id, 'pseudo', p.pseudo, 'avatar_path', p.avatar_path,
                                        'blocked_at', b.created_at) order by b.created_at desc)
    from private.blocks b join public.profiles p on p.id = b.blocked_id
    where b.blocker_id = v_uid
  ), '[]'::jsonb);
end;
$$;

-- Can the admin still write dares? (for the admin panel)
create function public.get_my_writing_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and not private.writing_suspended(auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on table private.reports, private.blocks from public, anon, authenticated;
revoke all on function
  private.is_blocked_pair(uuid, uuid),
  private.writing_suspended(uuid),
  private.guard_game_player(),
  private.guard_admin_dare()
from public, anon, authenticated;

revoke all on function
  public.report_player(uuid, uuid, public.report_reason, text),
  public.report_written_dare(uuid, public.report_reason, text),
  public.block_player(uuid),
  public.unblock_player(uuid),
  public.get_my_blocks(),
  public.get_my_writing_allowed()
from public, anon;
grant execute on function
  public.report_player(uuid, uuid, public.report_reason, text),
  public.report_written_dare(uuid, public.report_reason, text),
  public.block_player(uuid),
  public.unblock_player(uuid),
  public.get_my_blocks(),
  public.get_my_writing_allowed()
to authenticated;
