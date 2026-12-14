begin;
create table department_report_private.recurring (
 event_id uuid not null references public.events(id) on delete cascade,
 department text not null,
 reporter_id uuid not null references auth.users(id),
 assigned_by uuid not null references auth.users(id),
 starts_on date not null default ((now() at time zone 'Africa/Lagos')::date),
 primary key(event_id,department)
);
-- Store a service-level exception so sync never restores a department deliberately removed by the Lead Pastor.
create table department_report_private.skipped (
 service_id uuid not null references public.pulse_services(id) on delete cascade,
 department text not null,
 primary key(service_id,department)
);
alter table department_report_private.recurring enable row level security;
alter table department_report_private.skipped enable row level security;
revoke all on department_report_private.recurring,department_report_private.skipped from public,anon,authenticated;

create function department_report_private.seed_service(p_service uuid)
returns void language sql security definer set search_path='' as $$
 insert into department_report_private.reports(service_id,department,reporter_id,assigned_by)
 select distinct on (r.department) s.id,r.department,r.reporter_id,r.assigned_by
 from public.pulse_services s
 join department_report_private.recurring r on s.service_date>=r.starts_on
 join workspace_private.service_events c on c.event_id=r.event_id
 join public.events e on e.id=c.event_id and e.recurrence='weekly'
 join auth.users u on u.id=r.reporter_id and u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()
 where s.id=p_service
 and s.service_date>=(e.event_date at time zone 'Africa/Lagos')::date
 and (s.service_date-(e.event_date at time zone 'Africa/Lagos')::date)%7=0
 and s.service_time=(e.event_date at time zone 'Africa/Lagos')::time
 and (e.end_date is null or (s.service_date+s.service_time) at time zone 'Africa/Lagos'<=e.end_date)
 and (lower(trim(s.title))=lower(trim(e.name)) or (e.name='Sunday Celebration Service' and lower(trim(s.title))='sunday service'))
 and not exists(select 1 from department_report_private.skipped x where x.service_id=s.id and x.department=r.department)
 order by r.department,r.event_id
 on conflict(service_id,department) do nothing;
$$;

create function department_report_private.on_new_service()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform department_report_private.seed_service(new.id);
 return new;
end $$;
create trigger seed_department_reports after insert on public.pulse_services
 for each row execute function department_report_private.on_new_service();

create function department_report_private.keep_service_exception()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into department_report_private.skipped values(old.service_id,old.department) on conflict do nothing;
 return old;
end $$;
create trigger remember_department_report_removal after delete on department_report_private.reports
 for each row execute function department_report_private.keep_service_exception();

-- The existing shared calendar rule decides which weekly occurrences are eligible.
-- This job only materializes started occurrences on active, opted-in reporting schedules.
create function department_report_private.sync_weekly()
returns void language sql security definer set search_path='' as $$
 insert into public.pulse_services(title,service_date,service_time)
 select w.title,w.service_date,w.service_time from attendance_private.weekly_services() w
 where (w.service_date+w.service_time) at time zone 'Africa/Lagos'<=now()
 and exists(select 1 from department_report_private.recurring r
   join workspace_private.service_events c on c.event_id=r.event_id
   join public.events e on e.id=c.event_id and e.recurrence='weekly'
   where e.name=w.title and r.starts_on<=w.service_date
    and w.service_time=(e.event_date at time zone 'Africa/Lagos')::time
    and w.service_date>=(e.event_date at time zone 'Africa/Lagos')::date
    and (w.service_date-(e.event_date at time zone 'Africa/Lagos')::date)%7=0
    and (e.end_date is null or (w.service_date+w.service_time) at time zone 'Africa/Lagos'<=e.end_date))
 on conflict(service_date,service_time) do nothing;
$$;

create function department_report_private.schedule_state() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not preparation_private.lead() then return null; end if;
 return jsonb_build_object('catalog',department_report_private.catalog(),
 'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name) order by e.name)
  from public.events e join workspace_private.service_events c on c.event_id=e.id
  where e.recurrence='weekly' and (e.end_date is null or e.end_date>=now())),'[]'),
 'rules',coalesce((select jsonb_agg(jsonb_build_object('event',r.event_id,'name',e.name,'department',r.department,
  'reporter',coalesce(preparation_private.person(r.reporter_id),'Assigned reporter'),
  'active',c.event_id is not null and e.recurrence='weekly' and (e.end_date is null or e.end_date>=now()))
  order by e.name,r.department)
  from department_report_private.recurring r join public.events e on e.id=r.event_id
  left join workspace_private.service_events c on c.event_id=e.id),'[]'));
end $$;

create function department_report_private.save_rule(p_event uuid,p_department text,p_email text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); recipient uuid; event public.events;
begin
 if not preparation_private.lead() then raise exception 'Lead Pastor access required' using errcode='42501'; end if;
 if p_email is null then
  delete from department_report_private.recurring where event_id=p_event and department=p_department;
  return;
 end if;
 select e.* into event from public.events e join workspace_private.service_events c on c.event_id=e.id
  where e.id=p_event and e.recurrence='weekly' and (e.end_date is null or e.end_date>=now());
 if not found then raise exception 'Choose an active weekly service'; end if;
 if not exists(select 1 from jsonb_array_elements(department_report_private.catalog()) j where j->>'id'=p_department) then
  raise exception 'Choose a reporting department';
 end if;
 recipient:=preparation_private.account(p_email);
 if exists(select 1 from auth.users where id=recipient and banned_until>now()) then raise exception 'Choose a currently active login'; end if;
 insert into department_report_private.recurring(event_id,department,reporter_id,assigned_by)
 values(p_event,p_department,recipient,actor)
 on conflict(event_id,department) do update set reporter_id=excluded.reporter_id,assigned_by=excluded.assigned_by;
 -- Cover services already on the calendar without overwriting saved assignments.
 perform department_report_private.seed_service(s.id) from public.pulse_services s
  where s.service_date>=(now() at time zone 'Africa/Lagos')::date
    and s.service_time=(event.event_date at time zone 'Africa/Lagos')::time;
 perform department_report_private.sync_weekly();
end $$;

create function public.department_report_schedule() returns jsonb
language sql stable security invoker set search_path='' as $$
 select department_report_private.schedule_state()
$$;
create function public.save_department_report_rule(p_event uuid,p_department text,p_email text default null) returns void
language sql security invoker set search_path='' as $$
 select department_report_private.save_rule(p_event,p_department,p_email)
$$;
revoke all on function department_report_private.seed_service(uuid),department_report_private.on_new_service(),
 department_report_private.keep_service_exception(),department_report_private.sync_weekly(),
 department_report_private.schedule_state(),department_report_private.save_rule(uuid,text,text),
 public.department_report_schedule(),public.save_department_report_rule(uuid,text,text) from public,anon,authenticated;
grant execute on function department_report_private.schedule_state(),department_report_private.save_rule(uuid,text,text),
 public.department_report_schedule(),public.save_department_report_rule(uuid,text,text) to authenticated;

select cron.schedule('pulse-department-report-calendar','*/15 * * * *','select department_report_private.sync_weekly()');
commit;
