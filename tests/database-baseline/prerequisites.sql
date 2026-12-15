-- Test-only legacy shapes. No hosted rows, operational defaults or payment logic.
create type public.app_role as enum ('owner','pastor','manager','leader');
create table public.profiles(
  id uuid primary key references auth.users, full_name text, role public.app_role, department_id uuid,
  updated_at timestamptz
);
revoke update on public.profiles from anon, authenticated;
grant update (full_name,updated_at) on public.profiles to authenticated;
alter table public.profiles enable row level security;
create policy "Users can update their own profiles." on public.profiles for update
  using (auth.uid()=id) with check (auth.uid()=id);
create policy "Departments are viewable by authenticated users." on public.departments
  for select using (auth.role()='authenticated');
-- Older directory rows can omit descriptions. Do not loosen fresh installs.
alter table public.departments alter name drop not null, alter description drop not null,
  alter what_they_do drop not null, alter who_should_join drop not null, alter cta_text drop not null;

create table public.mta_registrations(
  id uuid primary key, full_name text not null, email text not null, phone text not null,
  created_at timestamptz not null, attendance_mode text not null, designation text, desire text,
  fast_commitment text not null, joining_fast boolean not null, ministry text, source text not null,
  status text not null, whatsapp text
);
create table public.mta_devotional_send_audit(
  id uuid primary key, registration_id uuid references public.mta_registrations,
  channel text not null, content_key text, created_at timestamptz not null, devotional_date date not null,
  dry_run boolean not null, error_message text, journey_day integer, provider_message_id text,
  run_id uuid not null, sent_at timestamptz, status text not null
);
create table public.mta_event_attendance(
  id uuid primary key, registration_id uuid not null references public.mta_registrations,
  reversed boolean not null, checked_in_at timestamptz not null, checked_in_by text not null,
  event_date date not null, method text not null, note text, reversed_at timestamptz, reversed_by text
);
alter table public.mta_registrations enable row level security;
alter table public.mta_event_attendance enable row level security;
alter table public.mta_devotional_send_audit enable row level security;
revoke all on public.mta_event_attendance from anon, authenticated;
create policy "MTA registrations insert open" on public.mta_registrations
  for insert to anon,authenticated with check (true);

create type public.treasury_role as enum ('admin','treasurer','approver','viewer');
create type public.currency_code as enum ('NGN','CAD');
create type public.pay_method as enum ('cash','bank_transfer','pos','online');
create type public.expense_category as enum (
  'rent_venue','fuel_generator','electricity','internet_data','media_equipment','transport','welfare',
  'events_programs','hospitality','repairs_maintenance','honorarium','printing_stationery',
  'cleaning','bank_charges','other'
);
create type public.income_category as enum (
  'tithe','sunday_offering','seed_offering','thanksgiving','special_offering',
  'pledge_redemption','kces_dues','donation','other'
);
create type public.expense_status as enum ('requested','approved','rejected','paid','voided');
create table public.treasury_members(
  id uuid primary key default gen_random_uuid(), church_id uuid not null, user_id uuid not null,
  role public.treasury_role not null, active boolean not null, full_name text not null,
  created_at timestamptz not null default now(), unique(church_id,user_id)
);
create table public.treasury_settings(
  church_id uuid primary key, approval_limit_cad numeric(14,2) not null,
  approval_limit_ngn numeric(14,2) not null, updated_at timestamptz not null
);
create table public.treasury_givers(
  id uuid primary key, church_id uuid not null, created_by uuid not null,
  full_name text not null, notes text, phone text, created_at timestamptz not null
);
create table public.treasury_income(
  id uuid primary key default gen_random_uuid(), church_id uuid not null, entry_date date not null,
  service text not null, category public.income_category not null, amount numeric(14,2) not null,
  currency public.currency_code not null, method public.pay_method not null,
  entered_by uuid not null default auth.uid(), confirmed_by uuid, confirmed_at timestamptz,
  reverses_id uuid unique references public.treasury_income, reversal_reason text,
  giver_id uuid references public.treasury_givers, count_sheet_path text, counted_by_1 text not null,
  counted_by_2 text, notes text, created_at timestamptz not null default now()
);
create table public.treasury_expenses(
  id uuid primary key, church_id uuid not null, entry_date date not null, category public.expense_category not null,
  description text not null, amount numeric(14,2) not null, currency public.currency_code not null,
  method public.pay_method not null, paid_to text not null, status public.expense_status not null,
  requested_by uuid not null, receipt_ref text, receipt_path text, created_at timestamptz not null default now(),
  decided_at timestamptz, decided_by uuid, decision_note text, paid_at timestamptz, paid_by uuid
);
alter table public.treasury_members enable row level security;
alter table public.treasury_settings enable row level security;
alter table public.treasury_givers enable row level security;
alter table public.treasury_income enable row level security;
alter table public.treasury_expenses enable row level security;
revoke all on public.treasury_members,public.treasury_settings,public.treasury_givers,
  public.treasury_income,public.treasury_expenses from anon;

-- Shape only. The migration must set security_invoker even with old grants.
create view public.treasury_monthly_summary as
  select church_id, date_trunc('month',entry_date::timestamptz)::date as month, currency,
    'income'::text as kind, category::text, sum(amount) as total, count(*) as entries
  from public.treasury_income group by 1,2,3,4,5;
