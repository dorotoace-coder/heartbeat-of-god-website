-- Schema-only contracts for dependencies that predate the versioned SQL.
-- Never install these substitutes on a hosted project.
do $$
begin
  if current_database() !~ '^pulse_replay_[0-9]+_(clean|legacy)$' then
    raise exception 'Expected a disposable replay database';
  end if;
  if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema auth;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz,
  last_sign_in_at timestamptz, banned_until timestamptz, raw_user_meta_data jsonb, deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema auth, storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.objects to anon;

create function auth.role() returns text language sql stable set search_path='' as $$
  select current_user::text
$$;
-- Emulate historical hosted defaults in these disposable databases only.
alter default privileges in schema public grant execute on functions to service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
