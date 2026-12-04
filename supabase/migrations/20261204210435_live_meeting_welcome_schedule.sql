begin;
alter table public.live_meetings
 add column starts_at timestamptz,
 add column opens_at timestamptz,
 add constraint live_meeting_schedule_order check(opens_at is null or (starts_at is not null and opens_at<=starts_at));

-- Public schedule only: never return invitations or restricted programs.
create or replace function public.public_live_meeting() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',title,'status',status,'starts_at',starts_at,'opens_at',opens_at)
 from public.live_meetings where program='sunday' and audience='public';
$$;
-- public_live_join and manual status activation are intentionally unchanged.
commit;
