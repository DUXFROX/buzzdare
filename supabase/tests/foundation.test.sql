-- =============================================================================
-- Tests for migration 20261214000000_foundation.sql
-- Run by scripts/test-db.sh as a superuser, after the shim and the migrations.
-- Everything runs in one transaction that is rolled back at the end.
-- Any failed check stops the run with an error naming the check.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create schema tests;

-- Act as a signed-in user, the way the Supabase Data API does it.
create function tests.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

-- Run a statement and require that it fails with a message containing `expected`.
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

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

-- Fixtures: A, B, C, D are auth users. Nobody has a profile yet.
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.dev'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.dev'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'c@test.dev'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'd@test.dev'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'e@test.dev'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'f@test.dev'),
  ('11111111-1111-4111-8111-111111111111', 'g@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'h@test.dev'),
  ('33333333-3333-4333-8333-333333333333', 'i@test.dev');

-- ---------------------------------------------------------------------------
-- Anonymous visitors get nothing
-- ---------------------------------------------------------------------------
do $$ begin
  perform tests.login_anon();
  perform tests.expect_error('select * from public.profiles', 'permission denied', 'anon cannot read profiles');
  perform tests.expect_error('select * from public.profile_private', 'permission denied', 'anon cannot read profile_private');
  perform tests.expect_error(
    $q$select public.complete_onboarding('1990-01-01', true, true, 'Anon', 'male')$q$,
    'permission denied', 'anon cannot call complete_onboarding');
  perform tests.expect_error('select private.can_see_profile(null)', 'permission denied', 'anon cannot use private helpers');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Onboarding: validation
-- ---------------------------------------------------------------------------
do $$
declare
  today date := private.age_reference_date();
begin
  perform tests.login('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  perform tests.expect_error(format($q$select public.complete_onboarding(%L, true, true, 'Max', 'male')$q$, today + 1),
    'INVALID_BIRTH_DATE', 'birth date in the future is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1899-12-31', true, true, 'Max', 'male')$q$,
    'INVALID_BIRTH_DATE', 'birth date before 1900 is refused');
  perform tests.expect_error($q$select public.complete_onboarding(null, true, true, 'Max', 'male')$q$,
    'INVALID_BIRTH_DATE', 'missing birth date is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', false, true, 'Max', 'male')$q$,
    'ADULT_CONFIRMATION_REQUIRED', '18+ box must be ticked');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, null, 'Max', 'male')$q$,
    'TERMS_NOT_ACCEPTED', 'terms must be accepted');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, 'M', 'male')$q$,
    'INVALID_PSEUDO', 'pseudo of 1 character is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, repeat('x', 21), 'male')$q$,
    'INVALID_PSEUDO', 'pseudo of 21 characters is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, 'Max' || chr(1) || 'Power', 'male')$q$,
    'INVALID_PSEUDO', 'pseudo with a control character is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, E' \n\t ', 'male')$q$,
    'INVALID_PSEUDO', 'pseudo made only of blanks is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, E'\u200B\u200B', 'male')$q$,
    'INVALID_PSEUDO', 'pseudo made of zero-width spaces is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, E'\u3164\u3164', 'male')$q$,
    'INVALID_PSEUDO', 'pseudo made of blank filler characters is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, E'Max\u202Elive', 'male')$q$,
    'INVALID_PSEUDO', 'right-to-left override is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, E'Ma\u0301\u0301\u0301x', 'male')$q$,
    'INVALID_PSEUDO', '3 stacked accents (zalgo) are refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, null, 'male')$q$,
    'INVALID_PSEUDO', 'missing pseudo is refused');
  perform tests.expect_error($q$select public.complete_onboarding('1990-01-01', true, true, 'Max', null)$q$,
    'INVALID_GENDER', 'missing gender is refused');
  reset role;
  perform tests.check(not exists (select 1 from public.profiles), 'no profile was created by refused calls');
end $$;

-- ---------------------------------------------------------------------------
-- Onboarding: success, normalisation, idempotency
-- ---------------------------------------------------------------------------
do $$
declare
  res text;
  today date := private.age_reference_date();
begin
  perform tests.login('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  res := public.complete_onboarding('1990-05-01', true, true, E'\t Max \n  la   Menace ', 'male', 'fr');
  perform tests.check(res = 'ok', 'adult can complete onboarding');
  perform tests.check((select pseudo from public.profiles) = 'Max la Menace', 'pseudo is trimmed; line breaks and runs of spaces become one space');
  perform tests.check((select gender from public.profile_private) = 'male', 'gender saved');
  perform tests.check((select locale from public.profile_private) = 'fr', 'locale saved');
  perform tests.check((select terms_version from public.profile_private) = '2026-12-14', 'terms version saved');
  perform tests.check((select adult_confirmed_at is not null from public.profile_private), '18+ check time saved');
  res := public.complete_onboarding('1990-05-01', true, true, 'Other', 'female');
  perform tests.check(res = 'already_completed', 'second call is a harmless no-op');
  perform tests.check((select pseudo from public.profiles) = 'Max la Menace', 'second call changed nothing');
  reset role;

  -- C turns 18 today: allowed. Emoji and accents are fine in a pseudo.
  perform tests.login('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
  res := public.complete_onboarding((today - interval '18 years')::date, true, true, E'Zoe\u0301 👨\u200D👩\u200D👧', 'unspecified', 'xx-YY');
  perform tests.check(res = 'ok', 'exactly 18 today is allowed');
  perform tests.check((select pseudo from public.profiles) = E'Zoe\u0301 👨\u200D👩\u200D👧', 'accents and emoji sequences are kept');
  perform tests.check((select locale from public.profile_private) = 'en', 'unknown locale falls back to en');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Onboarding: under 18 -> account deleted, nothing kept
-- ---------------------------------------------------------------------------
do $$
declare
  res text;
  today date := private.age_reference_date();
begin
  perform tests.login('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  res := public.complete_onboarding((today - interval '18 years' + interval '1 day')::date, true, true, 'Kiddo', 'male');
  perform tests.check(res = 'underage', 'one day short of 18 is refused');
  reset role;
  perform tests.check(not exists (select 1 from auth.users where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
    'underage account is deleted');
  perform tests.check(not exists (select 1 from public.profiles where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
    'no profile kept for a minor');
end $$;

-- ---------------------------------------------------------------------------
-- Reading: own rows only; no direct writes
-- ---------------------------------------------------------------------------
do $$ begin
  perform tests.login('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  perform tests.check((select count(*) from public.profiles) = 1, 'A sees exactly one profile (their own)');
  perform tests.check((select count(*) from public.profile_private) = 1, 'A sees exactly one private row (their own)');
  perform tests.check(not exists (select 1 from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
    'A cannot see C''s profile');
  perform tests.expect_error($q$update public.profiles set pseudo = 'Hacker'$q$, 'permission denied', 'no direct update of profiles');
  perform tests.expect_error($q$insert into public.profiles (id, pseudo) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Fake')$q$,
    'permission denied', 'no direct insert into profiles');
  perform tests.expect_error($q$delete from public.profile_private$q$, 'permission denied', 'no direct delete of profile_private');
  perform tests.expect_error($q$update public.profile_private set adult_confirmed_at = now()$q$, 'permission denied',
    'no direct update of consents');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- update_my_profile
-- ---------------------------------------------------------------------------
do $$ begin
  perform tests.login('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  perform public.update_my_profile(p_pseudo => ' Maxou ');
  perform tests.check((select pseudo from public.profiles) = 'Maxou', 'pseudo updated and trimmed');
  perform public.update_my_profile(p_gender => 'unspecified');
  perform tests.check((select gender from public.profile_private) = 'unspecified', 'gender updated');
  perform tests.check((select pseudo from public.profiles) = 'Maxou', 'null pseudo keeps the old one');
  perform public.update_my_profile(p_locale => 'en');
  perform tests.check((select locale from public.profile_private) = 'en', 'locale updated');
  perform tests.expect_error($q$select public.update_my_profile(p_pseudo => 'x')$q$, 'INVALID_PSEUDO', 'update refuses a bad pseudo');
  perform tests.expect_error($q$select public.update_my_profile(p_locale => 'FRA')$q$, 'INVALID_LOCALE', 'update refuses a bad locale');
  reset role;

  perform tests.login('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  perform tests.expect_error($q$select public.update_my_profile(p_pseudo => 'Ghost')$q$, 'PROFILE_NOT_FOUND',
    'update needs a profile');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Avatars: paths, ownership, storage policies
-- ---------------------------------------------------------------------------
do $$
declare
  old_path text;
  n int;
begin
  perform tests.login('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  -- Upload into own folder: allowed.
  insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/one.jpg');
  insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/two.jpg');
  perform tests.check(true, 'A can upload into their own folder');
  insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/three.jpg');
  perform tests.expect_error(
    $q$insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/four.jpg')$q$,
    'row-level security', 'a 4th file is refused (storage quota)');
  delete from storage.objects where name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/three.jpg';
  perform tests.expect_error(
    $q$insert into storage.objects (bucket_id, name) values ('avatars', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/evil.jpg')$q$,
    'row-level security', 'A cannot upload into C''s folder');
  perform tests.expect_error(
    $q$insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/x.exe')$q$,
    'row-level security', 'A cannot upload a file with a bad extension');
  perform tests.expect_error(
    $q$insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/sub/x.jpg')$q$,
    'row-level security', 'A cannot upload into a sub-folder');

  old_path := public.set_my_avatar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/one.jpg');
  perform tests.check(old_path is null, 'first photo: no previous path');
  old_path := public.set_my_avatar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/two.jpg');
  perform tests.check(old_path = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/one.jpg', 'new photo returns the old path');
  perform tests.expect_error($q$select public.set_my_avatar('cccccccc-cccc-4ccc-8ccc-cccccccccccc/one.jpg')$q$,
    'INVALID_AVATAR_PATH', 'cannot point to someone else''s photo');
  perform tests.expect_error($q$select public.set_my_avatar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/../c.jpg')$q$,
    'INVALID_AVATAR_PATH', 'path tricks are refused');
  perform tests.expect_error($q$select public.set_my_avatar(null)$q$, 'INVALID_AVATAR_PATH', 'null path is refused');
  perform tests.expect_error($q$select public.set_my_avatar('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/ghost.jpg')$q$,
    'AVATAR_NOT_FOUND', 'cannot point to a file that was never uploaded');

  delete from storage.objects where name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/one.jpg';
  get diagnostics n = row_count;
  perform tests.check(n = 1, 'A can delete their own file');
  reset role;

  -- C uploads a photo; A must not see or delete it.
  perform tests.login('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
  insert into storage.objects (bucket_id, name) values ('avatars', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/me.png');
  reset role;

  perform tests.login('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  perform tests.check((select count(*) from storage.objects) = 1, 'A only sees their own file');
  delete from storage.objects where name like 'cccccccc%';
  get diagnostics n = row_count;
  perform tests.check(n = 0, 'A cannot delete C''s file');
  old_path := public.clear_my_avatar();
  perform tests.check(old_path = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/two.jpg', 'clearing returns the old path');
  perform tests.check((select avatar_path from public.profiles) is null, 'photo cleared');
  reset role;

  -- D has no profile yet: may not upload anything.
  perform tests.login('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  perform tests.expect_error(
    $q$insert into storage.objects (bucket_id, name) values ('avatars', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd/a.jpg')$q$,
    'row-level security', 'no upload before the profile exists');
  reset role;

  -- Even an admin cannot store a photo path that belongs to another user.
  perform tests.expect_error(
    $q$update public.profiles set avatar_path = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/me.png' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$q$,
    'profiles_avatar_path_valid', 'database rejects a photo path from another folder');
end $$;

-- ---------------------------------------------------------------------------
-- Bucket settings
-- ---------------------------------------------------------------------------
do $$ begin
  perform tests.check((select not public from storage.buckets where id = 'avatars'), 'avatars bucket is private');
  perform tests.check((select file_size_limit from storage.buckets where id = 'avatars') = 2097152, 'avatars limited to 2 MB');
end $$;

-- ---------------------------------------------------------------------------
-- Account deletion cascades to all profile data
-- ---------------------------------------------------------------------------
do $$ begin
  delete from storage.objects where name like 'cccccccc%';
  delete from auth.users where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  perform tests.check(not exists (select 1 from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
    'deleting the account deletes the profile');
  perform tests.check(not exists (select 1 from public.profile_private where user_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
    'deleting the account deletes the private profile');
end $$;

-- ---------------------------------------------------------------------------
-- check_my_age: accounts created with Apple/Google before the age question
-- ---------------------------------------------------------------------------
do $$
declare
  res text;
  today date := private.age_reference_date();
begin
  perform tests.login_anon();
  perform tests.expect_error($q$select public.check_my_age('1990-01-01')$q$, 'permission denied', 'anon cannot call check_my_age');
  reset role;

  perform tests.login('ffffffff-ffff-4fff-8fff-ffffffffffff');
  perform tests.expect_error($q$select public.check_my_age('2999-01-01')$q$, 'INVALID_BIRTH_DATE', 'check_my_age refuses impossible dates');
  res := public.check_my_age('1995-03-03');
  perform tests.check(res = 'adult', 'check_my_age: adult');
  reset role;
  perform tests.check(exists (select 1 from auth.users where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'), 'adult account is kept');

  perform tests.login('11111111-1111-4111-8111-111111111111');
  res := public.check_my_age((today - interval '17 years')::date);
  perform tests.check(res = 'underage', 'check_my_age: under 18');
  reset role;
  perform tests.check(not exists (select 1 from auth.users where id = '11111111-1111-4111-8111-111111111111'),
    'check_my_age deletes the account of a minor at once');
end $$;

-- ---------------------------------------------------------------------------
-- Nightly purge of sign-ups that never got a profile (older than 48 h)
-- ---------------------------------------------------------------------------
do $$
declare
  n int;
begin
  update auth.users set created_at = now() - interval '3 days'
  where id in ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  n := private.purge_abandoned_signups();
  perform tests.check(n >= 1, 'purge removed old accounts without a profile');
  perform tests.check(not exists (select 1 from auth.users where id = '22222222-2222-4222-8222-222222222222'),
    'old account without profile is purged');
  perform tests.check(exists (select 1 from auth.users where id = '33333333-3333-4333-8333-333333333333'),
    'recent account without profile is kept (still signing up)');
  perform tests.check(exists (select 1 from auth.users where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
    'old account WITH a profile is kept');
end $$;

do $$ begin
  perform tests.login('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  perform tests.expect_error('select private.purge_abandoned_signups()', 'permission denied', 'players cannot run the purge');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Fallback: if the database role may not delete auth users, an underage
-- sign-up still answers 'underage' (the app then calls delete-account).
-- ---------------------------------------------------------------------------
revoke delete on auth.users from app_owner;
do $$
declare
  res text;
begin
  perform tests.login('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
  res := public.complete_onboarding('2015-01-01', true, true, 'Young', 'female');
  perform tests.check(res = 'underage', 'underage still detected without delete privilege');
  reset role;
  perform tests.check(not exists (select 1 from public.profiles where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'),
    'still no profile for the minor');
end $$;

\echo 'ALL FOUNDATION TESTS PASSED'
rollback;
