-- =============================================================================
-- Buzzdare — the cooldown is chosen when the game is created (user request, 15/12/2026)
--
-- "Wait before buzzing the same player again" is no longer changed during the
-- game. It is a game option, chosen on the "Create a game" screen, and only
-- when the admin both plays and buzzes players ("plays and sends", or "admin
-- decides" while playing). An admin who does not play ("controls everything")
-- has no limit at all.
--   * Choosing a value other than the default (10 min) needs Standard.
--   * Where the cooldown does not apply, it is stored as 0.
--   * public.set_admin_cooldown is removed.
-- =============================================================================

-- The admin plays AND sends dares: the only case with a cooldown.
create function private.admin_cooldown_applies(p_frequency public.challenge_frequency, p_role public.admin_role)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_role <> 'controls' and private.admin_can_send(p_frequency, p_role)
$$;

-- Games already created keep their value only where the cooldown applies.
update public.games set admin_cooldown_minutes = 0
where not private.admin_cooldown_applies(frequency, admin_role) and admin_cooldown_minutes <> 0;

-- No more changes during the game.
drop function public.set_admin_cooldown(uuid, smallint);

-- create_game gets the cooldown (optional: the app of the earlier steps does not send it).
drop function public.create_game(public.game_mode, smallint, public.game_duration,
                                 public.challenge_frequency, public.admin_role);

create function public.create_game(
  p_mode public.game_mode,
  p_intensity smallint,
  p_duration public.game_duration,
  p_frequency public.challenge_frequency,
  p_admin_role public.admin_role,
  p_admin_cooldown smallint default 10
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
  v_cooldown smallint;
  v_id       uuid;
  v_tries    integer := 0;
begin
  if p_mode is null or p_intensity is null or p_duration is null
     or p_frequency is null or p_admin_role is null
     or p_intensity not between 1 and 3
     or (p_mode = 'couple' and p_admin_role = 'controls')
     or p_admin_cooldown is null or p_admin_cooldown not between 0 and 120 then
    raise exception 'INVALID_GAME_OPTIONS' using errcode = '22023';
  end if;

  perform private.lock_user(v_uid);
  if private.active_game_of(v_uid) is not null then
    raise exception 'ALREADY_IN_GAME' using errcode = '55000';
  end if;

  -- The admin who does not play has no limit; otherwise the chosen value.
  v_cooldown := case when private.admin_cooldown_applies(p_frequency, p_admin_role) then p_admin_cooldown else 0 end;

  v_tier := private.plan_of(v_uid);
  v_required := private.required_tier(p_mode, p_intensity, p_duration, p_frequency, p_admin_role);
  -- Choosing the cooldown (anything but the default) is a Standard option.
  if v_cooldown <> 10 and private.admin_cooldown_applies(p_frequency, p_admin_role)
     and v_required < 'standard' then
    v_required := 'standard';
  end if;
  if v_required > v_tier then
    raise exception '%', 'PLAN_REQUIRED_' || upper(v_required::text) using errcode = '42501';
  end if;

  loop
    begin
      insert into public.games (code, admin_id, mode, intensity, duration, frequency, admin_role, max_players,
                                admin_cooldown_minutes)
      values (private.new_join_code(), v_uid, p_mode, p_intensity, p_duration, p_frequency, p_admin_role,
              private.max_players(v_tier, p_mode), v_cooldown)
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

revoke all on function private.admin_cooldown_applies(public.challenge_frequency, public.admin_role)
from public, anon, authenticated;

revoke all on function
  public.create_game(public.game_mode, smallint, public.game_duration, public.challenge_frequency,
                     public.admin_role, smallint)
from public, anon;
grant execute on function
  public.create_game(public.game_mode, smallint, public.game_duration, public.challenge_frequency,
                     public.admin_role, smallint)
to authenticated;
