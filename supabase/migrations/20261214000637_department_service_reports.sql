begin;
create schema department_report_private;
revoke all on schema department_report_private from public,anon,authenticated;
grant usage on schema department_report_private to authenticated;

create function department_report_private.catalog()
returns jsonb language sql immutable set search_path='' as $$
 select '[
  {"id":"choir","name":"Intimacy (Choir)","check":"Did rehearsal take place?","count":"Rehearsal attendance","notes":"Songs and issues"},
  {"id":"media","name":"Media & Creative","check":"Did the stream run successfully?","count":"Live views (if known)","extra":"Was the recording saved?","notes":"Equipment or stream issues"},
  {"id":"prayer","name":"Prayer","check":"Was pre-service prayer held?","count":"Prayer attendance","extra":"Were requests passed on where needed?","notes":"Prayer points or operational notes"},
  {"id":"outreach","name":"Outreach & Evangelism","check":"Did outreach take place?","count":"People reached","extra":"Are there contacts for follow-up?","notes":"Outcomes and next steps"},
  {"id":"sanitary","name":"Sanitary","check":"Was cleaning completed?","extra":"Are supplies needed?","notes":"Supplies or damage"},
  {"id":"ushers","name":"Ushering","check":"Were seating and welcome covered?","count":"Seats used (if counted)","notes":"Seating or operational issues"},
  {"id":"protocol","name":"Protocol","check":"Were protocol duties covered?","notes":"Operational issues"},
  {"id":"children","name":"Children","check":"Was children’s ministry held?","count":"Children present","notes":"Operational notes"},
  {"id":"followup","name":"Follow-up / Newcomer team","check":"Were newcomers handed over for follow-up?","notes":"Operational gaps"},
  {"id":"treasury","name":"Treasury","check":"Was the count recorded in Treasury?","extra":"Was the deposit recorded where due?","notes":"Operational notes without amounts"},
  {"id":"school","name":"Foundation School","check":"Was the class roll saved?","notes":"Operational notes"}
 ]'::jsonb
$$;

create table department_report_private.reports (
 service_id uuid not null references public.pulse_services(id),
 department text not null,
 reporter_id uuid not null references auth.users(id),
 assigned_by uuid not null references auth.users(id),
 assigned_at timestamptz not null default now(),
 answers jsonb,
 submitted_at timestamptz,
 primary key(service_id,department),
 check ((answers is null) = (submitted_at is null))
);
create index department_reports_reporter on department_report_private.reports(reporter_id,service_id);
alter table department_report_private.reports enable row level security;
revoke all on department_report_private.reports from public,anon,authenticated;

create function department_report_private.read(p_service uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); lead boolean:=preparation_private.lead(); pastor boolean:=false;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_service is not null then
  pastor:=duty_absence_private.is_duty_pastor(p_service);
  if not (lead or pastor) then raise exception 'Duty pastor access required' using errcode='42501'; end if;
 end if;
 return jsonb_build_object('lead',lead,'catalog',department_report_private.catalog(),
 'reports',coalesce((select jsonb_agg(jsonb_build_object('service',r.service_id,
   'title',s.title,'date',s.service_date,'time',s.service_time,'department',r.department,
   'reporter',coalesce(preparation_private.person(r.reporter_id),'Assigned reporter'),
   'submitted',r.submitted_at,'answers',r.answers,
   'available',(s.service_date+s.service_time) at time zone 'Africa/Lagos'<=now())
   order by s.service_date desc,s.service_time desc,r.department)
   from department_report_private.reports r join public.pulse_services s on s.id=r.service_id
   where case when p_service is null then r.reporter_id=actor else r.service_id=p_service end),'[]'));
end $$;

create function department_report_private.write(p_service uuid,p_department text,p_action text,p_email text,p_answers jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); template jsonb; service public.pulse_services; report department_report_private.reports;
 recipient uuid; quantity text;
begin
 if actor is null or (p_action in ('assign','remove') and not preparation_private.lead()) then
  raise exception 'Lead Pastor access required' using errcode='42501';
 end if;
 select value into template from jsonb_array_elements(department_report_private.catalog()) where value->>'id'=p_department;
 if template is null or p_action is null or p_action not in ('assign','remove','submit') then raise exception 'Choose a reporting department'; end if;
 select * into service from public.pulse_services where id=p_service;
 if not found then raise exception 'Choose an existing service'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_service::text||':'||p_department,0));
 select * into report from department_report_private.reports where service_id=p_service and department=p_department for update;
 if p_action='assign' then
  recipient:=preparation_private.account(p_email);
  if exists(select 1 from auth.users where id=recipient and banned_until>now()) then raise exception 'Choose a currently active login'; end if;
  if report.submitted_at is not null then raise exception 'This department has already submitted'; end if;
  insert into department_report_private.reports(service_id,department,reporter_id,assigned_by) values(p_service,p_department,recipient,actor)
   on conflict(service_id,department) do update set reporter_id=excluded.reporter_id,assigned_by=actor,assigned_at=now();
 elsif p_action='remove' then
  if report.submitted_at is not null then raise exception 'A submitted report stays in service history'; end if;
  delete from department_report_private.reports where service_id=p_service and department=p_department;
 else
  if report.reporter_id is distinct from actor then raise exception 'Report assignment required' using errcode='42501'; end if;
  if (service.service_date+service.service_time) at time zone 'Africa/Lagos'>now() then raise exception 'Submit once the service has started'; end if;
  if p_answers is null or jsonb_typeof(p_answers)<>'object' or octet_length(p_answers::text)>2500
   or p_answers-array['check','count','extra','notes']<>'{}'::jsonb
   or jsonb_typeof(p_answers->'check') is distinct from 'boolean'
   or (p_answers ? 'notes' and (jsonb_typeof(p_answers->'notes')<>'string' or length(p_answers->>'notes')>400))
   or (p_answers ? 'extra' and (not template ? 'extra' or jsonb_typeof(p_answers->'extra')<>'boolean')) then
   raise exception 'Check the answers and keep notes under 400 characters';
  end if;
  quantity:=p_answers->>'count';
  if p_answers ? 'count' and (not template ? 'count' or jsonb_typeof(p_answers->'count')<>'number'
     or quantity !~ '^[0-9]{1,6}$') then raise exception 'Enter a whole number between 0 and 999999'; end if;
  if report.submitted_at is not null then
   if report.answers=p_answers then return; end if;
   raise exception 'This report has already been submitted';
  end if;
  update department_report_private.reports set answers=p_answers,submitted_at=now()
   where service_id=p_service and department=p_department;
 end if;
end $$;

create function public.department_service_reports(p_service uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select department_report_private.read(p_service)
$$;
create function public.save_department_service_report(p_service uuid,p_department text,p_action text,
 p_email text default null,p_answers jsonb default null)
returns void language sql security invoker set search_path='' as $$
 select department_report_private.write(p_service,p_department,p_action,p_email,p_answers)
$$;
revoke all on all functions in schema department_report_private from public,anon,authenticated;
grant execute on function department_report_private.read(uuid),department_report_private.write(uuid,text,text,text,jsonb) to authenticated;
revoke all on function public.department_service_reports(uuid),public.save_department_service_report(uuid,text,text,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.department_service_reports(uuid),public.save_department_service_report(uuid,text,text,text,jsonb) to authenticated;
commit;
