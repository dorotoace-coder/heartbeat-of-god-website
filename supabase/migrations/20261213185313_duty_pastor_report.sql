begin;
create schema duty_report_private;
revoke all on schema duty_report_private from public, anon, authenticated;
grant usage on schema duty_report_private to authenticated;

create table duty_report_private.reports (
 service_id uuid primary key references public.pulse_services(id),
 pastor_id uuid not null references auth.users(id),
 status text not null default 'draft' check (status in ('draft','submitted','returned','reviewed')),
 version integer not null default 1,
 content jsonb not null default '{}',
 submitted_snapshot jsonb,
 review_note text,
 submitted_by uuid references auth.users(id),
 submitted_at timestamptz,
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table duty_report_private.reports enable row level security;
revoke all on duty_report_private.reports from public, anon, authenticated;

create function duty_report_private.eligible(p_user uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=p_user
   and u.email_confirmed_at is not null and coalesce(u.banned_until, '-infinity') <= now())
 and (exists(select 1 from public.pastorate_assignments a where a.user_id=p_user and a.active)
      or (p_user=auth.uid() and training_private.is_lead_pastor()))
$$;

create function duty_report_private.snapshot(p_service uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
   'headcount', (select jsonb_build_object('men',a.men,'women',a.women,'children',a.children,
     'total',a.men+a.women+a.children,'first_timers',a.first_timers)
     from public.service_attendance a where a.service_date=s.service_date and a.service_time=s.service_time and a.location='Akute'),
   'offering_recorded', exists(select 1 from public.treasury_income i
      where i.pulse_service_id=s.id and i.category::text='sunday_offering' and i.reverses_id is null
      and not exists(select 1 from public.treasury_income reversal where reversal.reverses_id=i.id)),
   'workers', coalesce((
     select jsonb_agg(jsonb_build_object('name',w.name,'arrival',w.arrived_at,'status',
       case when w.arrived_at is null then 'Not checked'
         when w.arrived_at > ((s.service_date+s.service_time) at time zone 'Africa/Lagos') then 'Late'
         else 'Present' end) order by w.name, w.arrived_at)
     from (
       select l.display_name as name,c.arrived_at from public.worker_service_checkins c
       join public.training_learners l on l.id=c.learner_id where c.service_id=s.id
       union all
       select coalesce(nullif(trim(p.full_name),''),'Assigned worker'),null::timestamptz
       from (select distinct t.owner_id from preparation_private.tasks t
         join preparation_private.plans plan on plan.service_id=t.service_id
         where t.service_id=s.id and not t.cancelled and not plan.cancelled and t.response='accepted') owners
       left join public.profiles p on p.id=owners.owner_id
       where not exists(select 1 from public.worker_service_checkins c
         join public.training_learners l on l.id=c.learner_id where c.service_id=s.id and l.user_id=owners.owner_id)
     ) w
   ), '[]'::jsonb)
 ) from public.pulse_services s where s.id=p_service
$$;

create function duty_report_private.read(p_service uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); lead boolean;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 lead:=coalesce(training_private.is_lead_pastor(),false);
 return jsonb_build_object('lead',lead,
 'candidates',case when lead then coalesce((
   select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name)
   from (
     select actor as id, 'Myself (Lead Pastor)'::text as name
     union all
     select a.user_id,a.display_name from public.pastorate_assignments a
       where a.user_id<>actor and a.active and duty_report_private.eligible(a.user_id)
   ) p
 ),'[]'::jsonb) else '[]'::jsonb end,
 'services',coalesce((
   select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'date',s.service_date,'time',s.service_time,
     'status',r.status,'pastor_id',r.pastor_id,'pastor_name',coalesce(a.display_name,p.full_name),
     'version',coalesce(r.version,0),'can_edit',r.pastor_id=actor and duty_report_private.eligible(actor),
     'content',case when s.id=p_service then r.content end,
     'submitted_at',r.submitted_at,'reviewed_at',r.reviewed_at,
     'review_note',case when s.id=p_service then r.review_note end,
     'facts',case when s.id=p_service then
       case when r.status in ('submitted','reviewed') then r.submitted_snapshot else duty_report_private.snapshot(s.id) end
     end)
     order by case when r.status='submitted' then 0 else 1 end,s.service_date desc,s.service_time desc)
   from public.pulse_services s
   left join duty_report_private.reports r on r.service_id=s.id
   left join public.pastorate_assignments a on a.user_id=r.pastor_id
   left join public.profiles p on p.id=r.pastor_id
   where (lead and (r.service_id is not null or s.service_date between
       (now() at time zone 'Africa/Lagos')::date-30 and (now() at time zone 'Africa/Lagos')::date+180))
     or (r.pastor_id=actor and duty_report_private.eligible(actor))
 ),'[]'::jsonb));
end $$;

create function duty_report_private.write(p_service uuid,p_version integer,p_action text,p_pastor uuid,p_content jsonb,p_note text)
returns integer language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); lead boolean; report duty_report_private.reports; entry record;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 lead:=coalesce(training_private.is_lead_pastor(),false);
 perform pg_advisory_xact_lock(hashtextextended('duty-report:'||p_service::text,0));
 select * into report from duty_report_private.reports where service_id=p_service for update;
 if not lead and (report.pastor_id is distinct from actor or not duty_report_private.eligible(actor)) then
   raise exception 'Duty pastor access required' using errcode='42501';
 end if;
 if coalesce(report.version,0) is distinct from p_version then
   raise exception 'This report changed. Reopen it before saving.' using errcode='40001';
 end if;
 if p_action='assign' and lead then
   if not duty_report_private.eligible(p_pastor) then raise exception 'Choose an active pastor with a confirmed login' using errcode='22023'; end if;
   if report.service_id is null then
     insert into duty_report_private.reports(service_id,pastor_id) values(p_service,p_pastor);
     return 1;
   end if;
   if report.status not in ('draft','returned') then raise exception 'Return the report before changing the duty pastor' using errcode='22023'; end if;
   update duty_report_private.reports set pastor_id=p_pastor where service_id=p_service;
 elsif p_action in ('save','submit') and report.pastor_id=actor and duty_report_private.eligible(actor) and report.status in ('draft','returned') then
   if jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>12000 then
     raise exception 'Enter valid report details' using errcode='22023';
   end if;
   for entry in select * from jsonb_each_text(p_content) loop
     if entry.key in ('start','end') then
       if entry.value is null or entry.value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Enter a valid Lagos time' using errcode='22023'; end if;
     elsif entry.key in ('salvations','rededications','holy_spirit') then
       if entry.value is null or entry.value !~ '^[0-9]{1,5}$' then raise exception 'Use a whole number from 0 to 99999' using errcode='22023'; end if;
     elsif entry.key in ('preacher','topic','scripture') then
       if entry.value is null or length(entry.value)>180 then raise exception 'Keep service details under 180 characters' using errcode='22023'; end if;
     elsif entry.key in ('facilities','attention','testimonies','announcements','observation') then
       if entry.value is null or length(entry.value)>600 then raise exception 'Keep each note under 600 characters' using errcode='22023'; end if;
     else raise exception 'Unsupported report field' using errcode='22023';
     end if;
   end loop;
   if p_action='submit' and coalesce(length(trim(p_content->>'topic')),0)=0 then
     raise exception 'Enter the service topic before submitting' using errcode='22023';
   end if;
   update duty_report_private.reports set content=p_content,
     status=case when p_action='submit' then 'submitted' else report.status end,
     submitted_by=case when p_action='submit' then actor else report.submitted_by end,
     submitted_at=case when p_action='submit' then now() else report.submitted_at end,
     reviewed_by=null, reviewed_at=null,
     submitted_snapshot=case when p_action='submit' then duty_report_private.snapshot(p_service) else null end,
     review_note=case when p_action='submit' then null else report.review_note end
   where service_id=p_service;
 elsif p_action in ('review','return') and lead and report.status='submitted' then
   if p_action='return' and length(trim(coalesce(p_note,''))) not between 1 and 600 then
     raise exception 'Enter a short correction note' using errcode='22023';
   end if;
   update duty_report_private.reports set status=case when p_action='review' then 'reviewed' else 'returned' end,
     reviewed_by=actor, reviewed_at=now(),
     review_note=case when p_action='return' then trim(p_note) end where service_id=p_service;
 else raise exception 'This action is unavailable for this report' using errcode='42501';
 end if;
 update duty_report_private.reports set version=version+1,updated_at=now() where service_id=p_service;
 return report.version+1;
end $$;

revoke all on all functions in schema duty_report_private from public, anon, authenticated;
grant execute on function duty_report_private.read(uuid), duty_report_private.write(uuid,integer,text,uuid,jsonb,text) to authenticated;

create function public.duty_reports(p_service uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$ select duty_report_private.read(p_service) $$;
create function public.duty_report_save(p_service uuid,p_version integer,p_action text,p_pastor uuid default null,p_content jsonb default null,p_note text default null)
returns integer language sql security invoker set search_path='' as $$
 select duty_report_private.write(p_service,p_version,p_action,p_pastor,p_content,p_note)
$$;
revoke all on function public.duty_reports(uuid),public.duty_report_save(uuid,integer,text,uuid,jsonb,text) from public,anon;
grant execute on function public.duty_reports(uuid),public.duty_report_save(uuid,integer,text,uuid,jsonb,text) to authenticated;
commit;
