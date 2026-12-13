begin;
alter table public.ministry_followup_requests drop constraint ministry_followup_requests_kind_check;
alter table public.ministry_followup_requests add constraint ministry_followup_requests_kind_check
 check (kind in ('visitor','ministry','absentee'));
alter table public.ministry_followup_requests drop constraint ministry_followup_requests_closure_outcome_check;
alter table public.ministry_followup_requests add constraint ministry_followup_requests_closure_outcome_check
 check (closure_outcome in ('completed','declined','corrected'));

create schema member_absence_private;
revoke all on schema member_absence_private from public,anon,authenticated;
grant usage on schema member_absence_private to authenticated;

create table member_absence_private.entries (
 service_id uuid not null references public.pulse_services(id),
 person_id uuid not null references public.congregation_people(id),
 reason text check(reason in ('sick','travel','work','family','transport','online','conflict','moved','no_response','other')),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 corrected_by uuid references auth.users(id),
 corrected_at timestamptz,
 followup_id uuid unique references public.ministry_followup_requests(id),
 primary key(service_id,person_id)
);
create index member_absence_person on member_absence_private.entries(person_id,service_id) where corrected_at is null;
alter table member_absence_private.entries enable row level security;
create table member_absence_private.task_members (
 task_id uuid primary key references public.ministry_followup_requests(id),
 person_id uuid not null references public.congregation_people(id)
);
create index member_absence_task_person on member_absence_private.task_members(person_id);
alter table member_absence_private.task_members enable row level security;
revoke all on all tables in schema member_absence_private from public,anon,authenticated;

create function member_absence_private.can_access(p_service uuid) returns boolean
language sql stable set search_path='' as $$
 select auth.uid() is not null and (preparation_private.lead()
   or exists(select 1 from duty_report_private.reports r where r.service_id=p_service
      and r.pastor_id=auth.uid() and duty_report_private.eligible(auth.uid())))
 and exists(select 1 from duty_report_private.reports where service_id=p_service)
$$;

create function member_absence_private.is_member(p_person uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from public.member_profile_intake
   where person_id=p_person and member_type='member' and reviewed_at is not null)
$$;

create function member_absence_private.read(p_service uuid,p_search text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare query text:=left(trim(coalesce(p_search,'')),80);
begin
 if not member_absence_private.can_access(p_service) then
  raise exception 'Duty pastor assignment required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'available',exists(select 1 from public.pulse_services s where s.id=p_service
    and (s.service_date+s.service_time) at time zone 'Africa/Lagos'<=now()),
  'members',coalesce((select jsonb_agg(to_jsonb(m) order by m.name) from (
    select p.id,p.full_name as name from public.congregation_people p
    where member_absence_private.is_member(p.id)
     and strpos(lower(p.full_name),lower(query))>0
     and not exists(select 1 from member_absence_private.entries e where e.service_id=p_service and e.person_id=p.id and e.corrected_at is null)
    order by p.full_name,p.id limit 35) m),'[]'),
  'workers',coalesce((select jsonb_agg(jsonb_build_object('id',w.user_id,'name',w.full_name) order by w.full_name)
    from public.outreach_workers w join auth.users u on u.id=w.user_id
    where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()),'[]'),
  'entries',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'reason',e.reason,
    'followup',f.id,'worker',coalesce(w.full_name,case when f.assigned_to is not null then 'Assigned worker' end),
    'due',f.followup_date,'closure',f.closure_outcome) order by p.full_name)
    from member_absence_private.entries e join public.congregation_people p on p.id=e.person_id
    left join public.ministry_followup_requests f on f.id=e.followup_id
    left join public.outreach_workers w on w.user_id=f.assigned_to
    where e.service_id=p_service and e.corrected_at is null),'[]')
 );
end $$;

create function member_absence_private.write(p_service uuid,p_person uuid,p_reason text,p_worker uuid,p_permission boolean,p_correct boolean)
returns void language plpgsql security definer set search_path='' as $$
declare service public.pulse_services; e member_absence_private.entries;
 person public.congregation_people; task uuid; actor uuid:=auth.uid();
begin
 -- Keep the assignment stable for this write, including concurrent report reassignment.
 perform 1 from duty_report_private.reports where service_id=p_service for update;
 if not member_absence_private.can_access(p_service) then
  raise exception 'Duty pastor assignment required' using errcode='42501';
 end if;
 select * into strict service from public.pulse_services where id=p_service;
 if (service.service_date+service.service_time) at time zone 'Africa/Lagos'>now() then
  raise exception 'Record absences once the service has started';
 end if;
 -- Serialize by member so opt-outs and repeat assignments use the saved history.
 select * into strict person from public.congregation_people where id=p_person for update;
 select * into e from member_absence_private.entries where service_id=p_service and person_id=p_person for update;
 if p_correct is true then
  if e.person_id is null or e.corrected_at is not null then return; end if;
  update public.ministry_followup_requests set completed_at=now(),closure_outcome='corrected'
   where id=e.followup_id and completed_at is null;
  update member_absence_private.entries set corrected_at=now(),corrected_by=actor
   where service_id=p_service and person_id=p_person;
  return;
 end if;
 if not member_absence_private.is_member(p_person) then raise exception 'Choose a reviewed member'; end if;
 if p_reason is not null and p_reason not in ('sick','travel','work','family','transport','online','conflict','moved','no_response','other') then
  raise exception 'Choose a valid reason';
 end if;
 if e.person_id is not null and e.corrected_at is null and (e.followup_id is not null or p_worker is null) then return; end if;
 if p_worker is not null then
  if p_permission is distinct from true then raise exception 'Confirm permission to contact the member'; end if;
  if not exists(select 1 from public.outreach_workers w join auth.users u on u.id=w.user_id
    where w.user_id=p_worker and u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()) then
   raise exception 'Choose an active follow-up worker';
  end if;
  if exists(select 1 from member_absence_private.task_members history join public.ministry_followup_requests f on f.id=history.task_id
    where history.person_id=p_person and f.closure_outcome='declined') then raise exception 'This member asked for no further contact'; end if;
  task:=gen_random_uuid();
  insert into public.ministry_followup_requests(id,kind,full_name,phone,contact_permission,followup_date,assigned_to,recorded_by)
   values(task,'absentee',person.full_name,nullif(left(trim(person.phone),80),''),true,(now() at time zone 'Africa/Lagos')::date+3,p_worker,actor);
  insert into member_absence_private.task_members(task_id,person_id) values(task,p_person);
 end if;
 insert into member_absence_private.entries(service_id,person_id,reason,recorded_by,followup_id)
  values(p_service,p_person,p_reason,actor,task)
  on conflict(service_id,person_id) do update set reason=excluded.reason, recorded_by=excluded.recorded_by,
   recorded_at=now(),corrected_at=null,corrected_by=null,followup_id=excluded.followup_id;
end $$;

create function member_absence_private.flags() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Africa/Lagos')::date; sunday date:=today-extract(dow from today)::integer;
begin
 if not preparation_private.lead() then return null; end if;
 -- Sunday stays on the previous pair until a recognized Sunday service starts.
 if today=sunday and not exists(select 1 from public.pulse_services s where s.service_date=sunday
    and lower(trim(s.title)) in ('sunday celebration service','sunday service')
    and (s.service_date+s.service_time) at time zone 'Africa/Lagos'<=now()) then sunday:=sunday-7; end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.name) from (
   select p.id,p.full_name as name,sunday as latest,sunday-7 as previous
   from public.congregation_people p
   where member_absence_private.is_member(p.id)
    and 2=(select count(distinct s.service_date) from member_absence_private.entries e
      join public.pulse_services s on s.id=e.service_id
      where e.person_id=p.id and e.corrected_at is null and s.service_date in (sunday,sunday-7)
       and lower(trim(s.title)) in ('sunday celebration service','sunday service'))
  ) q),'[]');
end $$;

create function public.member_absences(p_service uuid,p_search text default '')
returns jsonb language sql stable security invoker set search_path='' as $$
 select member_absence_private.read(p_service,p_search)
$$;
create function public.save_member_absence(p_service uuid,p_person uuid,p_reason text default null,
 p_worker uuid default null,p_permission boolean default false,p_correct boolean default false)
returns void language sql security invoker set search_path='' as $$
 select member_absence_private.write(p_service,p_person,p_reason,p_worker,p_permission,p_correct)
$$;
create function public.member_absence_flags() returns jsonb language sql stable security invoker set search_path='' as $$
 select member_absence_private.flags()
$$;
revoke all on all functions in schema member_absence_private from public,anon,authenticated;
grant execute on function member_absence_private.read(uuid,text),member_absence_private.write(uuid,uuid,text,uuid,boolean,boolean),
 member_absence_private.flags() to authenticated;
revoke all on function public.member_absences(uuid,text),public.save_member_absence(uuid,uuid,text,uuid,boolean,boolean),
 public.member_absence_flags() from public,anon,authenticated;
grant execute on function public.member_absences(uuid,text),public.save_member_absence(uuid,uuid,text,uuid,boolean,boolean),
 public.member_absence_flags() to authenticated;
commit;
