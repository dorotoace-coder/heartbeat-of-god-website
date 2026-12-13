begin;
create schema duty_absence_private;
revoke all on schema duty_absence_private from public, anon, authenticated;
grant usage on schema duty_absence_private to authenticated;

-- The duty roster has no department field. The Lead Pastor explicitly routes each
-- worker to one leader without granting that leader access to other staff records.
create table duty_absence_private.routes (
 worker_id uuid primary key references auth.users(id),
 leader_id uuid not null references auth.users(id),
 check(worker_id <> leader_id)
);
create table duty_absence_private.notices (
 id uuid primary key default gen_random_uuid(),
 service_id uuid not null references public.pulse_services(id),
 worker_id uuid not null references auth.users(id),
 reason text not null check(reason in ('sick','travel','work','family','emergency','other')),
 created_at timestamptz not null default now(),
 acknowledged_by uuid references auth.users(id),
 acknowledged_at timestamptz,
 unique(service_id, worker_id)
);
create table duty_absence_private.duties (
 notice_id uuid references duty_absence_private.notices(id),
 task_id uuid references preparation_private.tasks(id),
 primary key(notice_id, task_id)
);
alter table duty_absence_private.routes enable row level security;
alter table duty_absence_private.notices enable row level security;
alter table duty_absence_private.duties enable row level security;
revoke all on all tables in schema duty_absence_private from public, anon, authenticated;

create function duty_absence_private.is_duty_pastor(service uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from duty_report_private.reports r
  where r.service_id=service and r.pastor_id=auth.uid() and duty_report_private.eligible(auth.uid()))
$$;

create function duty_absence_private.state()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); lead boolean:=preparation_private.lead();
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 return jsonb_build_object(
  'lead',lead,
  'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'date',s.service_date,'time',s.service_time)
    order by s.service_date,s.service_time) from public.pulse_services s
    join preparation_private.plans plan on plan.service_id=s.id and not plan.cancelled
    where (s.service_date+s.service_time) at time zone 'Africa/Lagos'>now()
    and plan.service_at=(s.service_date+s.service_time) at time zone 'Africa/Lagos'
    and exists(select 1 from preparation_private.tasks t where t.service_id=s.id and not t.cancelled
     and t.status<>'done' and (t.owner_id=actor or t.backup_id=actor))
    and not exists(select 1 from duty_absence_private.notices n where n.service_id=s.id and n.worker_id=actor)),'[]'),
  'notices',coalesce((select jsonb_agg(jsonb_build_object(
    'id',n.id,'serviceId',n.service_id,'service',s.title,'date',s.service_date,
    'worker',coalesce(preparation_private.person(n.worker_id),'Assigned worker'),'mine',n.worker_id=actor,
    'leader',preparation_private.person(route.leader_id),
    'acknowledged',n.acknowledged_at is not null,
    'reason',case when n.worker_id=actor or lead or duty_absence_private.is_duty_pastor(s.id) then n.reason end,
    'manage',lead or route.leader_id=actor,
    'overdue',n.acknowledged_at is null and now()>=least(n.created_at+interval '12 hours',
      case when extract(isodow from s.service_date)=7 then ((s.service_date-1)+time '18:00') at time zone 'Africa/Lagos'
        else (s.service_date+s.service_time) at time zone 'Africa/Lagos' end),
    'duties',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,
     'status',case when t.cancelled or plan.cancelled then 'cancelled'
      when t.owner_id<>n.worker_id and t.response='accepted' then 'covered'
      when t.backup_id is not null and t.backup_response='accepted' then 'accepted'
      when t.backup_id is not null and t.backup_response='pending' then 'waiting'
      else 'needed' end,
     'replacement',case when t.owner_id<>n.worker_id then preparation_private.person(t.owner_id)
       else preparation_private.person(t.backup_id) end,
     'funded',exists(select 1 from preparation_private.funding f where f.task_id=t.id and f.released_at is not null))
     order by t.title)
     from duty_absence_private.duties d join preparation_private.tasks t on t.id=d.task_id
     join preparation_private.plans plan on plan.service_id=t.service_id where d.notice_id=n.id),'[]'))
    order by s.service_date desc,n.created_at desc)
   from duty_absence_private.notices n join public.pulse_services s on s.id=n.service_id
   left join duty_absence_private.routes route on route.worker_id=n.worker_id
   where s.service_date >= (now() at time zone 'Africa/Lagos')::date-30
     and (n.worker_id=actor or route.leader_id=actor or lead or duty_absence_private.is_duty_pastor(s.id))),'[]'));
end $$;

create function duty_absence_private.command(p_action text,p_id uuid,p_value text,p_task uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); n duty_absence_private.notices; plan preparation_private.plans;
 t preparation_private.tasks; replacement uuid; service_at timestamptz; leader uuid;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_action='route' then
  if not preparation_private.lead() then raise exception 'Lead Pastor approval required' using errcode='42501'; end if;
  if not exists(select 1 from auth.users where id=p_id and email_confirmed_at is not null) then
   raise exception 'Choose an existing verified worker';
  end if;
  if nullif(trim(p_value),'') is null then
   delete from duty_absence_private.routes where worker_id=p_id;
   return;
  end if;
  leader:=preparation_private.account(p_value);
  if leader=p_id then raise exception 'Choose a different account as leader'; end if;
  insert into duty_absence_private.routes(worker_id,leader_id) values(p_id,leader)
   on conflict(worker_id) do update set leader_id=excluded.leader_id;
  return;
 end if;
 if p_action='notice' then
  select * into plan from preparation_private.plans where service_id=p_id for update;
  if exists(select 1 from duty_absence_private.notices where service_id=p_id and worker_id=actor) then return; end if;
  select (s.service_date+s.service_time) at time zone 'Africa/Lagos' into service_at from public.pulse_services s where s.id=p_id;
  if plan.service_id is null or plan.cancelled or service_at<=now() or plan.service_at<>service_at
    or not exists(select 1 from preparation_private.tasks where service_id=p_id and not cancelled
       and status<>'done' and (owner_id=actor or backup_id=actor)) then
   raise exception 'Choose an upcoming service with an open duty assigned to you' using errcode='42501';
  end if;
  insert into duty_absence_private.notices(service_id,worker_id,reason) values(p_id,actor,p_value) returning * into n;
  insert into duty_absence_private.duties(notice_id,task_id)
   select n.id,id from preparation_private.tasks where service_id=p_id and not cancelled and status<>'done' and owner_id=actor;
  update preparation_private.tasks set
   response=case when owner_id=actor then 'declined' else response end,
   backup_response=case when backup_id=actor then 'declined' else backup_response end,
   version=version+1
   where service_id=p_id and not cancelled and status<>'done' and (owner_id=actor or backup_id=actor);
  return;
 end if;
 select * into n from duty_absence_private.notices where id=p_id;
 if n.id is null or not (preparation_private.lead() or exists(select 1 from duty_absence_private.routes
    where worker_id=n.worker_id and leader_id=actor)) then
  raise exception 'Assigned department leader required' using errcode='42501';
 end if;
 if p_action='acknowledge' then
  update duty_absence_private.notices set acknowledged_by=actor,acknowledged_at=now()
   where id=n.id and acknowledged_at is null;
  return;
 end if;
 select * into plan from preparation_private.plans where service_id=n.service_id for update;
 select (s.service_date+s.service_time) at time zone 'Africa/Lagos' into service_at from public.pulse_services s where s.id=n.service_id;
 select task.* into t from duty_absence_private.duties d join preparation_private.tasks task on task.id=d.task_id
  where d.notice_id=n.id and d.task_id=p_task for update of task;
 if t.id is null or plan.cancelled or plan.service_at<>service_at or service_at<=now() or t.cancelled or t.status='done'
   or t.owner_id<>n.worker_id then raise exception 'This duty is no longer open for cover'; end if;
 if exists(select 1 from preparation_private.funding f where f.task_id=t.id and f.released_at is not null) then
  raise exception 'Ask the coordinator to resolve the existing advance before changing cover';
 end if;
 if p_action='invite' then
  replacement:=preparation_private.account(p_value);
 elsif p_action='confirm' and t.backup_response='accepted' then
  replacement:=t.backup_id;
 else raise exception 'Choose a replacement who has accepted';
 end if;
 if replacement is null or replacement=n.worker_id or exists(select 1 from duty_absence_private.notices
  where service_id=n.service_id and worker_id=replacement) then raise exception 'Choose an available replacement'; end if;
 if p_action='invite' then
  update preparation_private.tasks set backup_id=replacement,backup_response='pending',version=version+1
   where id=t.id and backup_id is distinct from replacement;
 else
  update preparation_private.tasks set owner_id=replacement,backup_id=null,response='accepted',backup_response='pending',
   status='todo',note='',version=version+1 where id=t.id;
 end if;
 insert into preparation_private.audit(actor,action,target,version) values(actor,'absence_'||p_action,t.id,t.version+1);
end $$;

-- Existing roster edits must not make an absent worker appear available again.
create function duty_absence_private.keep_absent_response()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from duty_absence_private.notices where service_id=new.service_id and worker_id=new.owner_id) then
  new.response:='declined';
 end if;
 if new.backup_id is not null and exists(select 1 from duty_absence_private.notices
  where service_id=new.service_id and worker_id=new.backup_id) then
  new.backup_response:='declined';
 end if;
 return new;
end $$;
create trigger keep_absent_response before insert or update of owner_id,backup_id,response,backup_response
 on preparation_private.tasks for each row execute function duty_absence_private.keep_absent_response();

create function public.duty_absences() returns jsonb language sql stable security invoker set search_path='' as $$
 select duty_absence_private.state()
$$;
create function public.duty_absence_action(p_action text,p_id uuid,p_value text default null,p_task uuid default null)
returns void language sql security invoker set search_path='' as $$
 select duty_absence_private.command(p_action,p_id,p_value,p_task)
$$;
create function duty_absence_private.worker_for_routing(p_email text)
returns uuid language plpgsql stable security definer set search_path='' as $$
begin
 if not preparation_private.lead() then raise exception 'Lead Pastor approval required' using errcode='42501'; end if;
 return preparation_private.account(p_email);
end $$;
create function public.set_duty_absence_leader(p_worker_email text,p_leader_email text)
returns void language sql security invoker set search_path='' as $$
 select duty_absence_private.command('route',duty_absence_private.worker_for_routing(p_worker_email),p_leader_email,null)
$$;
revoke all on all functions in schema duty_absence_private from public, anon, authenticated;
grant execute on function duty_absence_private.state(), duty_absence_private.command(text,uuid,text,uuid),
 duty_absence_private.worker_for_routing(text) to authenticated;
revoke all on function public.duty_absences(),public.duty_absence_action(text,uuid,text,uuid),
 public.set_duty_absence_leader(text,text) from public, anon, authenticated;
grant execute on function public.duty_absences(),public.duty_absence_action(text,uuid,text,uuid),
 public.set_duty_absence_leader(text,text) to authenticated;
commit;
