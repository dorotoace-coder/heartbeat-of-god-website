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
  last_sign_in_at timestamptz, banned_until timestamptz, raw_user_meta_data jsonb);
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

create table public.profiles(
  id uuid primary key references auth.users, full_name text, role text, department_id uuid
);
create table public.mta_registrations(id uuid primary key, full_name text, email text, phone text, created_at timestamptz);
create table public.mta_devotional_send_audit(id uuid primary key);
create table public.mta_event_attendance(registration_id uuid references public.mta_registrations, reversed boolean);
alter table public.profiles enable row level security;
alter table public.mta_registrations enable row level security;
alter table public.mta_event_attendance enable row level security;
alter table public.mta_devotional_send_audit enable row level security;
grant select on public.profiles, public.mta_registrations to authenticated;
grant select, insert on public.mta_devotional_send_audit to authenticated;

-- The legacy summary is only needed as an invoker-view target for ALTER VIEW.
create type public.treasury_role as enum ('admin','treasurer','approver','viewer');
create type public.currency_code as enum ('NGN','CAD');
create type public.pay_method as enum ('cash','bank_transfer','pos','online');
create type public.expense_category as enum ('fuel_generator','other');
create type public.expense_status as enum ('requested','approved','rejected','paid','voided');
create table public.treasury_members(
  church_id uuid, user_id uuid, role public.treasury_role, active boolean, primary key(church_id,user_id)
);
create table public.treasury_income(
  id uuid primary key default gen_random_uuid(), church_id uuid, entry_date date, service text,
  category text, amount numeric, currency public.currency_code, method public.pay_method,
  entered_by uuid default auth.uid(), confirmed_by uuid, confirmed_at timestamptz,
  reverses_id uuid unique references public.treasury_income, reversal_reason text
);
create table public.treasury_expenses(
  id uuid primary key, church_id uuid, entry_date date, category public.expense_category,
  description text, amount numeric, currency public.currency_code, method public.pay_method,
  paid_to text, status public.expense_status, requested_by uuid, receipt_ref text
);
alter table public.treasury_members enable row level security;
alter table public.treasury_income enable row level security;
alter table public.treasury_expenses enable row level security;
create view public.treasury_monthly_summary as select count(*) as entries from public.treasury_income;
