-- =============================================================================
-- Buzzdare — Milestone 1: accounts, age gate, profiles, profile photos.
--
-- Security model (applies to every future migration too):
--   * Row Level Security (RLS) is enabled on every table.
--   * The app may READ the rows it is allowed to see (RLS policies), but it never
--     writes to tables directly. Every write goes through a SECURITY DEFINER
--     function ("RPC") that checks who is calling and validates every input.
--   * Helper functions live in the `private` schema, which is NOT exposed by the
--     Supabase Data API, so they can be used by policies but not called by apps.
--   * GDPR data minimisation: the date of birth is checked once, on the server,
--     at sign-up, and is NOT stored. We only keep the time of the 18+ check.
-- =============================================================================

create schema if not exists private;
comment on schema private is 'Internal helpers. Not exposed through the Data API.';

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.gender as enum ('male', 'female', 'unspecified');
comment on type public.gender is
  '"unspecified" = "prefer not to say". Never shown to other players; used server-side to pick fitting challenges.';

-- ---------------------------------------------------------------------------
-- Private helpers (pure functions)
-- ---------------------------------------------------------------------------

-- Version of the Terms/Privacy Policy that users accept at sign-up.
-- Bump it (new migration) when the documents change materially.
create function private.current_terms_version()
returns text
language sql
immutable
set search_path = ''
as $$ select '2026-12-14'::text $$;

-- "Today" for the 18+ check: the date in the timezone that is furthest ahead
-- (UTC+14). The app checks the age with the phone's own date, so the server
-- never refuses someone the app accepted just because of their timezone.
create function private.age_reference_date()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Pacific/Kiritimati')::date $$;

-- Trim the ends and collapse runs of whitespace (spaces, tabs, line breaks) into one space.
create function private.normalize_pseudo(p text)
returns text
language sql
immutable
set search_path = ''
as $$ select regexp_replace(regexp_replace(p, '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g') $$;

-- A pseudo is 2-20 characters once normalised. Emoji and accents are welcome, but not:
--  * control characters;
--  * invisible or "filler" characters and right-to-left overrides (blank or fake-looking names);
--  * 3+ stacked combining marks ("zalgo" text).
-- It must contain at least one visible character. Same rules in src/lib/pseudo.ts.
create function private.is_valid_pseudo(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and p = private.normalize_pseudo(p)
     and char_length(p) between 2 and 20
     and p !~ '[\u0001-\u001F\u007F-\u009F]'
     and p !~ '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u2800\u3164\uFEFF\uFFA0]'
     and p !~ '[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]{3}'
     and regexp_replace(p, '[\s\u200C\u200D\uFE00-\uFE0F\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]', '', 'g') <> ''
$$;

-- Profile photos are stored as "<user id>/<random name>.<jpg|jpeg|png|webp>".
-- Returns the owner's id if the path has exactly that shape, otherwise null.
create function private.avatar_path_owner(path text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{1,64}\.(jpg|jpeg|png|webp)$'
      then split_part(path, '/', 1)::uuid
  end
$$;

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- What other players may see: pseudo and photo. Nothing else.
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  pseudo      text not null,
  avatar_path text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profiles_pseudo_valid check (private.is_valid_pseudo(pseudo)),
  constraint profiles_avatar_path_valid
    check (avatar_path is null or private.avatar_path_owner(avatar_path) = id)
);
comment on table public.profiles is 'Public part of a player profile (visible to the player, and later to co-players).';

-- Only the owner (and the server) may read this.
create table public.profile_private (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  gender             public.gender not null,
  locale             text not null default 'en' check (locale ~ '^[a-z]{2}$'),
  adult_confirmed_at timestamptz not null,
  terms_version      text not null,
  terms_accepted_at  timestamptz not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on table public.profile_private is 'Private part of a profile: gender (for challenge matching), language (for notifications), legal consents.';
comment on column public.profile_private.adult_confirmed_at is 'When the server verified the user was 18+. The date of birth itself is not stored.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

create trigger profile_private_set_updated_at
  before update on public.profile_private
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Visibility rules (used by RLS policies)
-- ---------------------------------------------------------------------------

-- Who may see a profile (pseudo + photo)? For now: only yourself.
-- Milestone 2 redefines this function to also allow players of the same game.
create function private.can_see_profile(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target is not null and target = (select auth.uid())
$$;

-- Raises INVALID_BIRTH_DATE for impossible dates; true when 18 or older.
create function private.is_adult(p_birth_date date)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date := private.age_reference_date();
begin
  if p_birth_date is null or p_birth_date > v_today or p_birth_date < date '1900-01-01' then
    raise exception 'INVALID_BIRTH_DATE' using errcode = '22023';
  end if;
  return p_birth_date <= (v_today - interval '18 years')::date;
end;
$$;

-- Deletes an auth account (and, by cascade, everything linked to it).
-- Returns false if this database role may not do it; the app then falls back
-- to the delete-account Edge Function, and the daily purge is the last net.
create function private.delete_auth_user(uid uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.users where id = uid;
  return true;
exception when insufficient_privilege then
  return false;
end;
$$;

create function private.has_profile(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = uid)
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;

create policy "profiles: readable when visible"
  on public.profiles for select
  to authenticated
  using (private.can_see_profile(id));

create policy "profile_private: readable by its owner"
  on public.profile_private for select
  to authenticated
  using (user_id = (select auth.uid()));

-- No insert/update/delete policies: writes only happen through the RPCs below.
-- Explicit privileges, so this works whatever the project's default grants are.
revoke all on public.profiles, public.profile_private from anon, authenticated;
grant select on public.profiles, public.profile_private to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs called by the app
-- Errors are raised with a stable CODE as message; the app translates them.
-- ---------------------------------------------------------------------------

-- Finish sign-up: server-side age gate (18+), consents, pseudo and gender.
-- Returns 'ok', 'already_completed' (safe retry) or 'underage'.
create function public.complete_onboarding(
  p_birth_date date,
  p_adult_confirmed boolean,
  p_terms_accepted boolean,
  p_pseudo text,
  p_gender public.gender,
  p_locale text default 'en'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_pseudo text := private.normalize_pseudo(p_pseudo);
  v_locale text := case when p_locale ~ '^[a-z]{2}$' then p_locale else 'en' end;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;

  -- A second call (network retry, double tap) changes nothing.
  if private.has_profile(v_uid) then
    return 'already_completed';
  end if;

  if not private.is_adult(p_birth_date) then
    -- Under 18: remove the account at once, so we keep no data about a minor.
    perform private.delete_auth_user(v_uid);
    return 'underage';
  end if;

  if p_adult_confirmed is distinct from true then
    raise exception 'ADULT_CONFIRMATION_REQUIRED' using errcode = '22023';
  end if;
  if p_terms_accepted is distinct from true then
    raise exception 'TERMS_NOT_ACCEPTED' using errcode = '22023';
  end if;
  if not coalesce(private.is_valid_pseudo(v_pseudo), false) then
    raise exception 'INVALID_PSEUDO' using errcode = '22023';
  end if;
  if p_gender is null then
    raise exception 'INVALID_GENDER' using errcode = '22023';
  end if;

  insert into public.profiles (id, pseudo)
  values (v_uid, v_pseudo)
  on conflict (id) do nothing;

  if not found then
    -- Lost a race with a concurrent call: the profile already exists.
    return 'already_completed';
  end if;

  insert into public.profile_private (
    user_id, gender, locale, adult_confirmed_at, terms_version, terms_accepted_at
  ) values (
    v_uid, p_gender, v_locale, now(), private.current_terms_version(), now()
  );

  return 'ok';
end;
$$;

-- Age check for an account that exists but has no profile yet (e.g. created with
-- Apple or Google before the date-of-birth question). Under 18 -> account deleted.
-- Returns 'adult' or 'underage'.
create function public.check_my_age(p_birth_date date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if private.has_profile(v_uid) then
    return 'adult'; -- already checked when the profile was created
  end if;
  if not private.is_adult(p_birth_date) then
    perform private.delete_auth_user(v_uid);
    return 'underage';
  end if;
  return 'adult';
end;
$$;

-- Edit your profile. Pass null to keep a value unchanged.
create function public.update_my_profile(
  p_pseudo text default null,
  p_gender public.gender default null,
  p_locale text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_pseudo text := private.normalize_pseudo(p_pseudo);
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if not private.has_profile(v_uid) then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if p_pseudo is not null and not coalesce(private.is_valid_pseudo(v_pseudo), false) then
    raise exception 'INVALID_PSEUDO' using errcode = '22023';
  end if;
  if p_locale is not null and p_locale !~ '^[a-z]{2}$' then
    raise exception 'INVALID_LOCALE' using errcode = '22023';
  end if;

  if p_pseudo is not null then
    update public.profiles set pseudo = v_pseudo
    where id = v_uid and pseudo is distinct from v_pseudo;
  end if;

  if p_gender is not null or p_locale is not null then
    update public.profile_private
    set gender = coalesce(p_gender, gender),
        locale = coalesce(p_locale, locale)
    where user_id = v_uid;
  end if;
end;
$$;

-- Point your profile at a photo you just uploaded to the "avatars" bucket.
-- Returns the previous photo path (or null) so the app can delete that file.
create function public.set_my_avatar(p_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_old text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if p_path is null or private.avatar_path_owner(p_path) is distinct from v_uid then
    raise exception 'INVALID_AVATAR_PATH' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = p_path) then
    raise exception 'AVATAR_NOT_FOUND' using errcode = 'P0002';
  end if;

  select avatar_path into v_old from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.profiles set avatar_path = p_path where id = v_uid;
  return v_old;
end;
$$;

-- Remove your photo. Returns the previous path (or null) for file cleanup.
create function public.clear_my_avatar()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_old text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;

  select avatar_path into v_old from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.profiles set avatar_path = null where id = v_uid;
  return v_old;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges: nothing for anonymous visitors.
-- ---------------------------------------------------------------------------
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
-- Needed because RLS policies (here and on storage.objects) call these.
grant execute on function private.can_see_profile(uuid) to authenticated;
grant execute on function private.has_profile(uuid) to authenticated;
grant execute on function private.avatar_path_owner(text) to authenticated;
grant execute on function private.is_valid_pseudo(text) to authenticated;
grant execute on function private.normalize_pseudo(text) to authenticated;

revoke all on function public.complete_onboarding(date, boolean, boolean, text, public.gender, text) from public, anon;
revoke all on function public.update_my_profile(text, public.gender, text) from public, anon;
revoke all on function public.set_my_avatar(text) from public, anon;
revoke all on function public.clear_my_avatar() from public, anon;
revoke all on function public.check_my_age(date) from public, anon;
grant execute on function public.complete_onboarding(date, boolean, boolean, text, public.gender, text) to authenticated;
grant execute on function public.update_my_profile(text, public.gender, text) to authenticated;
grant execute on function public.set_my_avatar(text) to authenticated;
grant execute on function public.clear_my_avatar() to authenticated;
grant execute on function public.check_my_age(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private "avatars" bucket (photos are served with signed URLs).
-- The server enforces the size (2 MB) and the file types.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- How many photo files a user has (old photos are deleted on change, so 1 normally).
create function private.avatar_file_count(uid uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from storage.objects
  where bucket_id = 'avatars' and name like uid::text || '/%'
$$;
grant execute on function private.avatar_file_count(uuid) to authenticated;

-- See a photo if you may see the profile it belongs to.
create policy "avatars: readable when profile visible"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and private.can_see_profile(private.avatar_path_owner(name))
  );

-- Upload only into your own folder, with a valid name, once your profile exists.
create policy "avatars: upload into own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and private.avatar_path_owner(name) = (select auth.uid())
    and (select private.has_profile((select auth.uid())))
    and (select private.avatar_file_count((select auth.uid()))) < 3
  );

-- Delete only your own files.
create policy "avatars: delete own files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and private.avatar_path_owner(name) = (select auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Data minimisation: accounts that never finished sign-up (no profile) are
-- deleted after 48 hours. No photo can exist without a profile, so nothing
-- else needs cleaning. Runs every night at 03:17 UTC with Supabase Cron.
-- ---------------------------------------------------------------------------
create function private.purge_abandoned_signups(p_older_than interval default interval '48 hours')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from auth.users u
  where u.created_at < now() - p_older_than
    and not exists (select 1 from public.profiles p where p.id = u.id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function private.purge_abandoned_signups(interval) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron with schema pg_catalog;
      perform cron.schedule(
        'buzzdare-purge-abandoned-signups',
        '17 3 * * *',
        'select private.purge_abandoned_signups()'
      );
    exception when others then
      raise warning 'Could not schedule the nightly purge (%). Enable "Cron" in Dashboard > Integrations, then run: select cron.schedule(''buzzdare-purge-abandoned-signups'', ''17 3 * * *'', ''select private.purge_abandoned_signups()'');', sqlerrm;
    end;
  else
    raise notice 'pg_cron is not available here: the nightly purge is not scheduled.';
  end if;
end;
$$;
