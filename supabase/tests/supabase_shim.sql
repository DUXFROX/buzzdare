-- =============================================================================
-- Minimal imitation of the parts of Supabase our migrations rely on, so they can
-- be tested on a plain PostgreSQL (no Docker). NOT used in production.
--
-- Run as a superuser on an empty database. It creates:
--   * the API roles anon / authenticated / service_role
--   * app_owner: plays Supabase's "postgres" role (not a superuser) and runs
--     the migrations, so SECURITY DEFINER functions behave as in production
--   * auth.users, auth.uid(), auth.jwt(), auth.role()
--   * storage.buckets and storage.objects (with RLS enabled)
-- =============================================================================

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
-- Supabase's postgres role is not a superuser but bypasses RLS (that is why
-- SQL migrations can create buckets and SECURITY DEFINER functions see all rows).
create role app_owner login nosuperuser noinherit bypassrls;

do $$ begin
  execute format('grant create on database %I to app_owner', current_database());
end $$;

-- public schema, with the default grants Supabase gives the API roles
grant usage, create on schema public to app_owner;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role app_owner in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role app_owner in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges for role app_owner in schema public
  grant all on sequences to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- auth
-- ---------------------------------------------------------------------------
create schema auth;

create table auth.users (
  id         uuid primary key default gen_random_uuid(),
  email      text,
  created_at timestamptz not null default now()
);

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create function auth.role() returns text language sql stable as $$
  select auth.jwt() ->> 'role'
$$;

grant usage on schema auth to anon, authenticated, service_role, app_owner;
grant execute on all functions in schema auth to anon, authenticated, service_role, app_owner;
-- Like Supabase's postgres role: may reference and delete auth users.
grant select, references, delete on auth.users to app_owner;

-- ---------------------------------------------------------------------------
-- storage
-- ---------------------------------------------------------------------------
create schema storage;

create table storage.buckets (
  id                 text primary key,
  name               text not null,
  owner              uuid,
  public             boolean not null default false,
  file_size_limit    bigint,
  allowed_mime_types text[],
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text references storage.buckets (id),
  name       text not null,
  owner      uuid,
  owner_id   text,
  metadata   jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket_id, name)
);

alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;

-- In Supabase, migrations may create buckets and add policies on storage.objects.
alter table storage.objects owner to app_owner;
grant usage on schema storage to anon, authenticated, service_role, app_owner;
grant select, insert, update on storage.buckets to app_owner;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
