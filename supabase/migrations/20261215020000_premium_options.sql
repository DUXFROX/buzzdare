-- =============================================================================
-- Buzzdare — Milestone 6: premium options.
--   * Pause (full-day and weekend games): a player pauses and resumes their own
--     participation without stopping the others. While paused they get no dare
--     and are nobody's partner. Pausing cancels a dare not revealed yet.
--   * The admin sends dares, with the "admin decides" frequency or the roles
--     "plays and sends" / "controls everything":
--       - a surprise dare from the catalog (the admin does not see it), or
--       - with "controls everything" or "admin decides" (Premium), a dare the
--         admin writes, checked by private.dare_text_problem before it is sent
--         (it can be reported in milestone 7);
--       - a chosen player cannot be chosen again before a cooldown
--         (games.admin_cooldown_minutes, changed by the admin at any time).
--     When the admin decides, nothing is sent automatically, and a dare nobody
--     opened is not passed on to another player either.
--   * Duel: both players get the duel (two linked dares, both buzzed). If one
--     of them declines, lets it expire, plays the joker or pauses, the duel is
--     off for both (no point). Once played, each says whether they won; when
--     both have answered: winner 1 point, loser 0.5; if they disagree, 0.5
--     each. Witnesses do not settle duels.
--   * Confirmation push: when a dare waits for a confirmation, its partner (or,
--     for a dare written by the admin, the admin) gets a generic push. Sneaky:
--     "you were the target of a secret mission!". Never the dare text.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Rules (easy-to-change constants)
-- ---------------------------------------------------------------------------

-- Games long enough for players to pause.
create function private.can_pause(p_duration public.game_duration)
returns boolean language sql immutable set search_path = '' as $$
  select p_duration in ('full_day', 'weekend')
$$;

-- The admin may send dares ("admin decides", or a role that sends).
create function private.admin_can_send(p_frequency public.challenge_frequency, p_role public.admin_role)
returns boolean language sql immutable set search_path = '' as $$
  select p_frequency = 'admin' or p_role in ('plays_and_sends', 'controls')
$$;

-- ... and write their own ("controls everything" or "admin decides": Premium options).
create function private.admin_can_write(p_frequency public.challenge_frequency, p_role public.admin_role)
returns boolean language sql immutable set search_path = '' as $$
  select p_frequency = 'admin' or p_role = 'controls'
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
alter table public.games
  add column admin_cooldown_minutes smallint not null default 10
    check (admin_cooldown_minutes between 0 and 120);
comment on column public.games.admin_cooldown_minutes is
  'Minutes before the admin may choose the same player again.';

alter table public.game_players
  add column paused_at timestamptz,
  add column picked_at timestamptz;
comment on column public.game_players.paused_at is 'Set while the player has paused (full-day and weekend games).';
comment on column public.game_players.picked_at is 'Last time the admin chose this player for a dare (cooldown).';

alter table public.game_challenges
  alter column challenge_id drop not null,
  add column custom_text text check (custom_text is null or char_length(custom_text) between 5 and 200),
  add column sent_by uuid references public.profiles (id) on delete set null,
  add column duel_id uuid,
  add column claim boolean,
  add column confirm_push_sent boolean not null default false,
  add constraint game_challenges_one_text check ((challenge_id is null) <> (custom_text is null));
comment on column public.game_challenges.custom_text is 'A dare written by the admin (checked when sent). Otherwise challenge_id.';
comment on column public.game_challenges.sent_by is 'The admin, for a dare the admin chose to send.';
comment on column public.game_challenges.duel_id is 'Both dares of a duel share it (the id of the first one).';
comment on column public.game_challenges.claim is 'Duel: what this player says (true = I won).';
-- Dares already waiting before this migration: no late push.
update public.game_challenges set confirm_push_sent = true;
create index game_challenges_duel on public.game_challenges (duel_id) where duel_id is not null;
create index game_challenges_confirm_push on public.game_challenges (answered_at)
  where status = 'awaiting_validation' and not confirm_push_sent;

-- ---------------------------------------------------------------------------
-- Written dares: the check before sending
-- ---------------------------------------------------------------------------

-- Returns null if the text may be sent, else the reason. Same content rules as
-- the catalog (spec §9), checked on the text in lower case without accents.
-- A word list cannot judge a dare: written dares can also be reported.
create function private.dare_text_problem(p_text text, p_mode public.game_mode)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_plain text;
begin
  if p_text is null or char_length(p_text) < 5 then
    return 'DARE_TEXT_TOO_SHORT';
  end if;
  if char_length(p_text) > 200 then
    return 'DARE_TEXT_TOO_LONG';
  end if;
  -- No links, e-mail addresses or phone numbers (spam, personal data).
  if p_text ~* '(https?://|www\.|@|\m[a-z0-9-]+\.(com|net|org|fr|be|eu|io|me|ly|gg|co|app)\M)'
     or p_text ~ '[0-9]([ .-]?[0-9]){7,}' then
    return 'DARE_TEXT_NOT_ALLOWED';
  end if;
  v_plain := ' ' || regexp_replace(
    translate(lower(p_text),
              'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸŒÆ',
              'aaaaaaceeeeiiiinooooouuuuyyoaaaaaaaceeeeiiiinooooouuuuyyoa'),
    '[^a-z0-9]+', ' ', 'g') || ' ';
  if v_plain ~ ('\m(' || array_to_string(array[
       -- alcohol
       'alcoo?l\w*', 'alcohol\w*', 'bieres?', 'beers?', 'vins?', 'wines?', 'vodka', 'whiske?y', 'rhum', 'rum',
       'tequila', 'cocktails?', 'liqueurs?', 'liquor', 'shots?', 'shooters?', 'aperos?', 'ivres?', 'drunk',
       'bourre(e|s|es)?', 'booze', 'bar',
       -- sexual content, nudity
       'sex\w*', 'porn\w*', 'nue?s?', 'nudes?', 'naked', 'nudite', 'nudity', 'deshabill\w*', 'undress\w*',
       'strip\w*', 'lingerie', 'underwear', 'sous vetements?', 'culottes?', 'calecons?', 'soutien gorge',
       'seins?', 'breasts?', 'boobs?', 'fesses?', 'butt', 'erotic\w*', 'erotique\w*', 'orgasm\w*', 'masturb\w*',
       'lap dance',
       -- danger, illegal acts, public places, strangers
       'couteaux?', 'knife', 'knives', 'feu', 'fire', 'briquets?', 'lighters?', 'bougies?', 'candles?',
       'conduire', 'drive', 'driving', 'voiture', 'routes?', 'roads?', 'rues?', 'streets?', 'traffic',
       'circulation', 'toits?', 'roofs?', 'balcons?', 'balcony', 'escalad\w*', 'grimp\w*', 'climb\w*',
       'drogues?', 'drugs?', 'weed', 'cannabis', 'voler', 'steal\w*', 'shoplift\w*', 'police',
       'inconnu(e|s|es)?', 'strangers?', 'etrangl\w*', 'choke', 'respiration', 'breath\w*', 'vertige', 'dizzy',
       'dehors', 'outside', 'voisin(e|s|es)?', 'neighbou?rs?', 'suicid\w*', 'armes?', 'guns?', 'poison\w*',
       -- insults
       'connard\w*', 'connasse\w*', 'salope\w*', 'pute\w*', 'putain\w*', 'encul\w*', 'batard\w*', 'niqu\w*',
       'ntm', 'fdp', 'pd', 'pedes?', 'tapettes?', 'gouines?', 'negres?', 'bougnoul\w*', 'fuck\w*', 'shit\w*',
       'bitch\w*', 'cunt\w*', 'whores?', 'sluts?', 'fags?', 'faggots?', 'nigg\w*', 'dicks?', 'cocks?', 'pussy',
       'assholes?'
     ], '|') || ')\M') then
    return 'DARE_TEXT_NOT_ALLOWED';
  end if;
  -- Kisses and hugs: Couple mode only, as in the catalog.
  if p_mode <> 'couple' and v_plain ~ '\m(bisous?|embrass\w*|calins?|kiss\w*|cuddl\w*|hugs?|hugging|hugged)\M' then
    return 'DARE_TEXT_NOT_ALLOWED';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Helpers for dares written by the admin
-- ---------------------------------------------------------------------------

-- Text of a dare in the player's language: written by the admin, or from the catalog.
create function private.dare_text(p_dare_id uuid, p_locale text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(d.custom_text, private.challenge_text(d.challenge_id, d.target_id, p_locale))
  from public.game_challenges d where d.id = p_dare_id
$$;

-- Does someone else have to confirm this dare? A written dare always does.
create function private.dare_needs_confirmation(p_dare_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select c.requires_validation or c.type = 'other_player'
                   from public.challenges c where c.id = d.challenge_id), true)
  from public.game_challenges d where d.id = p_dare_id
$$;

-- ---------------------------------------------------------------------------
-- Duels: the two sides stay together
-- ---------------------------------------------------------------------------

-- As soon as one side declines, expires, plays the joker or is cancelled, the
-- other side is cancelled too (no point).
create function private.duel_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.duel_id is not null
     and new.status in ('declined', 'zapped', 'swapped', 'cancelled')
     and old.status in ('sent', 'opened', 'accepted', 'awaiting_validation') then
    update public.game_challenges
    set status = 'cancelled', resolved_at = now(), points = 0
    where duel_id = new.duel_id and id <> new.id
      and status in ('sent', 'opened', 'accepted', 'awaiting_validation');
  end if;
  return null;
end;
$$;

create trigger game_challenges_duel_follow
  after update of status on public.game_challenges
  for each row execute function private.duel_follow();

-- ---------------------------------------------------------------------------
-- Picking and sending (replaces the milestone 5 version)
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
-- Pushes (replaces the milestone 3 version): new dares, and dares waiting for
-- a confirmation. Generic texts only, never the dare.
-- ---------------------------------------------------------------------------
create or replace function private.send_pushes()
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
    select c.id
    from public.game_challenges c
    where not c.push_sent and c.status = 'sent'
    order by c.sent_at
    limit 100
    for update skip locked
  ), marked as (
    update public.game_challenges c set push_sent = true
    from pending p where c.id = p.id
    returning c.game_id, c.player_id as user_id, 'dare'::text as kind, false as duel
  ), confirm_pending as (
    select c.id
    from public.game_challenges c
    where c.status = 'awaiting_validation' and not c.confirm_push_sent
      and coalesce(c.target_id, c.sent_by) is not null
    order by c.answered_at
    limit 100
    for update skip locked
  ), confirm_marked as (
    update public.game_challenges c set confirm_push_sent = true
    from confirm_pending p where c.id = p.id
    returning c.game_id, coalesce(c.target_id, c.sent_by) as user_id, 'confirm'::text as kind,
              c.duel_id is not null as duel
  ), messages as (
    select * from marked
    union all
    select * from confirm_marked
  )
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', case
             when m.kind = 'dare' then
               case when pp.locale = 'fr' then 'Tu as été Buzzé ! ⚡' else 'You''ve been Buzzed! ⚡' end
             when m.duel then
               case when pp.locale = 'fr' then 'Duel : ton adversaire a donné son résultat' else 'Duel: your opponent gave their result' end
             when g.mode = 'sneaky' then
               case when pp.locale = 'fr' then 'Tu étais la cible d''une mission secrète ! 🕵️' else 'You were the target of a secret mission! 🕵️' end
             else
               case when pp.locale = 'fr' then 'Un défi attend ta confirmation' else 'A dare needs your confirmation' end
           end,
           'body', case
             when m.kind = 'dare' then
               case when pp.locale = 'fr' then 'Ouvre Buzzdare pour découvrir ton défi.' else 'Open Buzzdare to see your dare.' end
             when m.duel then
               case when pp.locale = 'fr' then 'Ouvre Buzzdare pour donner le tien.' else 'Open Buzzdare to give yours.' end
             else
               case when pp.locale = 'fr' then 'Ouvre Buzzdare pour confirmer.' else 'Open Buzzdare to confirm it.' end
           end,
           'sound', 'default',
           'priority', 'high',
           'channelId', 'dares',
           'data', jsonb_build_object('type', m.kind, 'game_id', m.game_id)
         )), count(*)
  into v_messages, v_count
  from messages m
  join public.games g on g.id = m.game_id
  join private.push_tokens t on t.user_id = m.user_id
  join public.profile_private pp on pp.user_id = m.user_id;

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
-- The clock (replaces the milestone 3 version): paused players, duels and
-- games where the admin decides.
-- ---------------------------------------------------------------------------
create or replace function private.game_tick()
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

  -- 3. Not opened in time: zapped (no penalty). The dare goes to ANOTHER player
  --    (playing, not paused, nothing waiting); the zapper waits a whole cycle.
  --    Not for a duel (it is off for both) nor when the admin decides.
  for r in
    select c.*, g.frequency
    from public.game_challenges c
    join public.games g on g.id = c.game_id
    where c.status = 'sent' and c.open_deadline < now()
    for update of c skip locked
  loop
    update public.game_challenges set status = 'zapped', resolved_at = now() where id = r.id;
    update public.game_players gp
    set next_challenge_at = now() + coalesce(private.next_delay(r.frequency), interval '1 day')
    where gp.game_id = r.game_id and gp.user_id = r.player_id;

    continue when r.duel_id is not null or r.frequency = 'admin';
    select gp.user_id into v_other
    from public.game_players gp
    where gp.game_id = r.game_id and gp.is_playing and gp.paused_at is null and gp.user_id <> r.player_id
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
    and gp.is_playing and gp.paused_at is null and gp.next_challenge_at is null;

  -- 5. Players whose time has come, not paused, with nothing waiting, get a dare.
  for r in
    select gp.game_id, gp.user_id
    from public.game_players gp
    join public.games g on g.id = gp.game_id
    where g.status = 'running' and g.frequency <> 'admin' and gp.is_playing and gp.paused_at is null
      and gp.next_challenge_at <= now()
      and not private.has_active_challenge(gp.game_id, gp.user_id)
    for update of gp skip locked
  loop
    -- A duel sent earlier in this loop may already have given this player a dare.
    continue when private.has_active_challenge(r.game_id, r.user_id);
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
-- What a player's screen shows (replaces the milestone 3 version)
-- ---------------------------------------------------------------------------
create or replace function public.get_game_state(p_game_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := private.require_profile();
  v_locale  text;
  v_admin   boolean;
  v_mine    public.game_challenges%rowtype;
  v_other   public.game_challenges%rowtype;
  v_type    public.challenge_type;
  v_valid   boolean;
begin
  if not private.is_game_member(p_game_id) then
    if exists (select 1 from private.game_bans b where b.game_id = p_game_id and b.user_id = v_uid) then
      raise exception 'REMOVED_FROM_GAME' using errcode = '42501';
    end if;
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  select pp.locale into v_locale from public.profile_private pp where pp.user_id = v_uid;
  v_admin := exists (select 1 from public.games g where g.id = p_game_id and g.admin_id = v_uid);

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
    v_type := coalesce((select c.type from public.challenges c where c.id = v_mine.challenge_id), 'self');
    v_valid := private.dare_needs_confirmation(v_mine.id);
    if v_mine.duel_id is not null then
      select * into v_other from public.game_challenges d
      where d.duel_id = v_mine.duel_id and d.id <> v_mine.id;
    end if;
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
        'last_call_until', case when g.status = 'finished' then g.closed_at + private.last_call() end,
        'admin_cooldown_minutes', g.admin_cooldown_minutes,
        'can_pause', private.can_pause(g.duration),
        'admin_can_send', v_admin and private.admin_can_send(g.frequency, g.admin_role),
        'admin_can_write', v_admin and private.admin_can_write(g.frequency, g.admin_role)
      ),
      'players', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', p.id, 'pseudo', p.pseudo, 'avatar_path', p.avatar_path,
                 'is_admin', gp.is_admin, 'is_playing', gp.is_playing, 'joined_at', gp.joined_at,
                 'joker_used', gp.joker_used,
                 'paused', gp.paused_at is not null,
                 'score', coalesce((select sum(c.points) from public.game_challenges c
                                    where c.game_id = g.id and c.player_id = gp.user_id), 0),
                 -- Only for the admin, who chooses players: busy now, chosen again from when.
                 'busy', case when v_admin then private.has_active_challenge(g.id, gp.user_id) end,
                 'available_at', case when v_admin and gp.picked_at is not null
                                      then gp.picked_at + make_interval(mins => g.admin_cooldown_minutes) end
               ) order by gp.joined_at)
        from public.game_players gp
        join public.profiles p on p.id = gp.user_id
        where gp.game_id = g.id
      ), '[]'::jsonb),
      'my_challenge', case when v_mine.id is null then null else jsonb_build_object(
        'id', v_mine.id,
        'status', v_mine.status,
        'type', v_type,
        'requires_validation', v_valid,
        'sent_at', v_mine.sent_at,
        'open_deadline', v_mine.open_deadline,
        'opened_at', v_mine.opened_at,
        'answer_deadline', v_mine.answer_deadline,
        -- Revealed only once opened.
        'text', case when v_mine.status = 'sent' then null else private.dare_text(v_mine.id, v_locale) end,
        'target', case when v_mine.target_id is null or v_mine.status = 'sent' then null else jsonb_build_object(
          'user_id', v_mine.target_id,
          'pseudo', (select p.pseudo from public.profiles p where p.id = v_mine.target_id)) end,
        'written', v_mine.custom_text is not null,
        'from_admin', v_mine.sent_by is not null,
        'duel', case when v_mine.duel_id is null then null else jsonb_build_object(
          'opponent_status', v_other.status,
          'my_claim', v_mine.claim,
          'opponent_answered', v_other.claim is not null
        ) end
      ) end,
      'to_validate', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', c.id,
                 'performer', (select p.pseudo from public.profiles p where p.id = c.player_id),
                 'text', private.dare_text(c.id, v_locale),
                 'is_target', c.target_id = v_uid,
                 'written', c.custom_text is not null
               ) order by c.answered_at)
        from public.game_challenges c
        where c.game_id = g.id and c.status = 'awaiting_validation' and c.player_id <> v_uid
          and c.duel_id is null
      ), '[]'::jsonb)
    )
    from public.games g
    where g.id = p_game_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Player actions (replace the milestone 3 versions)
-- ---------------------------------------------------------------------------

-- "Did you do it?" Alone: success (1) or failed (0.5). With another player, or a
-- written dare: "yes" waits for a confirmation. Duel: "yes" = "I won"; settled
-- once both players have answered.
create or replace function public.report_challenge(p_challenge_id uuid, p_done boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := private.require_profile();
  v_duel  uuid;
  v_row   public.game_challenges%rowtype;
  v_other public.game_challenges%rowtype;
  v_win   boolean;
begin
  -- Duel: lock both sides in the same order as the opponent would (no deadlock).
  select d.duel_id into v_duel from public.game_challenges d where d.id = p_challenge_id;
  if v_duel is not null then
    perform 1 from public.game_challenges d where d.duel_id = v_duel order by d.id for update;
  end if;

  v_row := private.own_challenge(p_challenge_id, v_uid, true);
  if v_row.status <> 'accepted' then
    raise exception 'CHALLENGE_NOT_AVAILABLE' using errcode = '55000';
  end if;
  if p_done is null then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;

  if v_row.duel_id is not null then
    select * into v_other from public.game_challenges d
    where d.duel_id = v_row.duel_id and d.id <> v_row.id;
    if v_other.id is null or v_other.status <> 'awaiting_validation' or v_other.claim is null then
      update public.game_challenges
      set status = 'awaiting_validation', claim = p_done, answered_at = now()
      where id = v_row.id;
      return 'awaiting_validation';
    end if;
    -- Both have answered: a winner and a loser if they agree, else 0.5 each.
    v_win := p_done and not v_other.claim;
    update public.game_challenges d
    set status = case
          when p_done <> v_other.claim and (case when d.id = v_row.id then p_done else v_other.claim end)
            then 'success'::public.challenge_status
          else 'failed'::public.challenge_status
        end,
        points = case
          when p_done <> v_other.claim and (case when d.id = v_row.id then p_done else v_other.claim end) then 1
          else 0.5
        end,
        claim = case when d.id = v_row.id then p_done else d.claim end,
        answered_at = case when d.id = v_row.id then now() else d.answered_at end,
        validated_by = case when d.id = v_row.id then v_other.player_id else v_row.player_id end,
        resolved_at = now()
    where d.id in (v_row.id, v_other.id);
    return case when v_win then 'success' else 'failed' end;
  end if;

  if p_done and private.dare_needs_confirmation(v_row.id) then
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

-- The partner (or any other player, as a witness) confirms a dare. Not duels:
-- both players settle them.
create or replace function public.validate_challenge(p_challenge_id uuid, p_success boolean)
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
  if v_row.duel_id is not null then
    raise exception 'DUEL_SETTLED_BY_PLAYERS' using errcode = '42501';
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

-- Pause or resume one's own participation (full-day and weekend games).
-- Pausing cancels a dare not revealed yet; one already revealed can still be answered.
create function public.set_paused(p_game_id uuid, p_paused boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_profile();
  v_game public.games%rowtype;
begin
  if p_paused is null then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  select * into v_game from public.games g where g.id = p_game_id;
  if v_game.id is null or not private.is_game_member(p_game_id) then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  if v_game.status <> 'running' then
    raise exception 'GAME_NOT_RUNNING' using errcode = '55000';
  end if;
  if not private.can_pause(v_game.duration) then
    raise exception 'PAUSE_NOT_AVAILABLE' using errcode = '55000';
  end if;
  if not exists (select 1 from public.game_players gp
                 where gp.game_id = p_game_id and gp.user_id = v_uid and gp.is_playing) then
    raise exception 'NOT_PLAYING' using errcode = '55000';
  end if;

  if p_paused then
    update public.game_players set paused_at = now()
    where game_id = p_game_id and user_id = v_uid and paused_at is null;
    update public.game_challenges set status = 'cancelled', resolved_at = now(), points = 0
    where game_id = p_game_id and player_id = v_uid and status = 'sent';
    return 'paused';
  end if;
  update public.game_players
  set paused_at = null,
      next_challenge_at = now() + coalesce(private.next_delay(v_game.frequency), interval '1 day')
  where game_id = p_game_id and user_id = v_uid and paused_at is not null;
  return 'playing';
end;
$$;

-- Admin: minutes before the same player can be chosen again (0 to 120).
create function public.set_admin_cooldown(p_game_id uuid, p_minutes smallint)
returns smallint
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
  if v_game.status not in ('lobby', 'running') then
    raise exception 'GAME_NOT_RUNNING' using errcode = '55000';
  end if;
  if p_minutes is null or p_minutes not between 0 and 120 then
    raise exception 'INVALID_GAME_OPTIONS' using errcode = '22023';
  end if;
  update public.games set admin_cooldown_minutes = p_minutes where id = p_game_id;
  return p_minutes;
end;
$$;

-- Admin: buzz a chosen player now, with a surprise dare from the catalog
-- (p_text null; the admin does not see it) or a dare the admin wrote.
create function public.admin_send_challenge(p_game_id uuid, p_player uuid, p_text text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := private.require_profile();
  v_game    public.games%rowtype;
  v_gp      public.game_players%rowtype;
  v_text    text;
  v_problem text;
  v_id      uuid;
begin
  select * into v_game from public.games g where g.id = p_game_id;
  if v_game.id is null or v_game.admin_id <> v_uid then
    raise exception 'NOT_GAME_ADMIN' using errcode = '42501';
  end if;
  if v_game.status <> 'running' then
    raise exception 'GAME_NOT_RUNNING' using errcode = '55000';
  end if;
  if not private.admin_can_send(v_game.frequency, v_game.admin_role) then
    raise exception 'ADMIN_CANNOT_SEND' using errcode = '42501';
  end if;

  select * into v_gp from public.game_players gp
  where gp.game_id = p_game_id and gp.user_id = p_player
  for update;
  if v_gp.user_id is null or not v_gp.is_playing then
    raise exception 'PLAYER_NOT_PLAYING' using errcode = '55000';
  end if;
  if v_gp.paused_at is not null then
    raise exception 'PLAYER_PAUSED' using errcode = '55000';
  end if;
  if private.has_active_challenge(p_game_id, p_player) then
    raise exception 'PLAYER_BUSY' using errcode = '55000';
  end if;
  if v_gp.picked_at is not null
     and v_gp.picked_at + make_interval(mins => v_game.admin_cooldown_minutes) > now() then
    raise exception 'PLAYER_COOLDOWN' using errcode = '55000';
  end if;

  if p_text is null then
    v_id := private.send_challenge(p_game_id, p_player);
    if v_id is null then
      raise exception 'NO_DARE_AVAILABLE' using errcode = '55000';
    end if;
    update public.game_challenges set sent_by = v_uid where id = v_id;
  else
    if not private.admin_can_write(v_game.frequency, v_game.admin_role) then
      raise exception 'ADMIN_CANNOT_WRITE' using errcode = '42501';
    end if;
    if p_player = v_uid then
      raise exception 'CANNOT_WRITE_FOR_SELF' using errcode = '22023';
    end if;
    v_text := btrim(regexp_replace(p_text, '\s+', ' ', 'g'));
    v_problem := private.dare_text_problem(v_text, v_game.mode);
    if v_problem is not null then
      raise exception '%', v_problem using errcode = '22023';
    end if;
    insert into public.game_challenges (game_id, player_id, custom_text, sent_by, status, open_deadline)
    values (p_game_id, p_player, v_text, v_uid, 'sent', now() + private.open_window(false))
    returning id into v_id;
    update public.game_players
    set next_challenge_at = now() + coalesce(private.next_delay(v_game.frequency), interval '1 day')
    where game_id = p_game_id and user_id = p_player;
  end if;

  update public.game_players set picked_at = now() where game_id = p_game_id and user_id = p_player;
  -- Buzz now rather than at the next minute of the clock.
  perform private.send_pushes();
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.can_pause(public.game_duration),
  private.admin_can_send(public.challenge_frequency, public.admin_role),
  private.admin_can_write(public.challenge_frequency, public.admin_role),
  private.dare_text_problem(text, public.game_mode),
  private.dare_text(uuid, text),
  private.dare_needs_confirmation(uuid),
  private.duel_follow()
from public, anon, authenticated;

revoke all on function
  public.set_paused(uuid, boolean),
  public.set_admin_cooldown(uuid, smallint),
  public.admin_send_challenge(uuid, uuid, text)
from public, anon;
grant execute on function
  public.set_paused(uuid, boolean),
  public.set_admin_cooldown(uuid, smallint),
  public.admin_send_challenge(uuid, uuid, text)
to authenticated;
