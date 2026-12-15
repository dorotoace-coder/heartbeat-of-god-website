begin;

-- Appointments are explicit. A member's department preference is never an access grant.
create table workspace_private.department_heads (
 department_id uuid primary key references public.departments(id),
 leader_id uuid not null references auth.users(id),
 appointed_by uuid not null references auth.users(id),
 appointed_at timestamptz not null default now()
);
create index department_heads_leader on workspace_private.department_heads(leader_id);
create table workspace_private.welfare_pastor (
 singleton boolean primary key default true check(singleton),
 pastor_id uuid not null references public.pastorate_assignments(user_id) on delete cascade,
 appointed_by uuid not null references auth.users(id),
 appointed_at timestamptz not null default now()
);
alter table workspace_private.department_heads enable row level security;
alter table workspace_private.welfare_pastor enable row level security;
revoke all on workspace_private.department_heads,workspace_private.welfare_pastor from public,anon,authenticated;

-- Only explicitly reviewed workers move together. A later individual change detaches that worker.
alter table duty_absence_private.routes add column department_id uuid references workspace_private.department_heads;
create index routes_department on duty_absence_private.routes(department_id) where department_id is not null;
create index routes_leader on duty_absence_private.routes(leader_id);
create function workspace_private.detach_route() returns trigger language plpgsql set search_path='' as $$
begin
 if new.leader_id is distinct from old.leader_id then new.department_id:=null; end if;
 return new;
end $$;
create trigger individual_route before update of leader_id on duty_absence_private.routes
 for each row execute function workspace_private.detach_route();

create function workspace_private.end_welfare() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from workspace_private.welfare_pastor where pastor_id=old.user_id;
 return new;
end $$;
create trigger end_welfare after update of active on public.pastorate_assignments
 for each row when (not new.active) execute function workspace_private.end_welfare();
revoke all on function workspace_private.detach_route(),workspace_private.end_welfare() from public,anon,authenticated;

-- Show the responsibility to the appointed pastor. This confers no access to case information.
create function public.my_welfare_role() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from workspace_private.welfare_pastor w
 join public.pastorate_assignments a on a.user_id=w.pastor_id and a.active
 join auth.users u on u.id=w.pastor_id where w.pastor_id=auth.uid()
 and u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now())
$$;

-- Include heads before the first worker is linked. Preserve legacy individual routing.
create or replace function newcomer_private.receivers()
returns table(account uuid,destination text,label text) language sql stable security definer set search_path='' as $$
 select x.account,x.destination,x.label from (
  select t.id as account,'foundation_school'::text as destination,t.full_name as label from public.foundation_teachers t
  union
  select r.leader_id,'department',p.full_name from (
   select leader_id from duty_absence_private.routes union select leader_id from workspace_private.department_heads
  ) r join public.profiles p on p.id=r.leader_id
 ) x join auth.users u on u.id=x.account
 where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()
 and nullif(trim(x.label),'') is not null
$$;

create function public.leadership_state() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare snapshot jsonb;
begin
 if preparation_private.lead() is not true or public.staff_workspace() is distinct from 'pastor' then
  raise exception 'Lead Pastor required' using errcode='42501';
 end if;
 with directory as (
  select u.id, coalesce(nullif(trim(p.full_name),''),t.full_name,o.full_name,a.display_name,m.full_name) as name,
   p.department_id as team, nullif(trim(p.full_name),'') is not null as named,
   t.id is not null as teacher, o.user_id is not null as outreach, coalesce(f.active,false) as lead,
   a.user_id is not null as pastor,
   (t.id is null and o.user_id is null and not exists(select from public.media_vault_staff where user_id=u.id)
    and not exists(select from public.service_attendance_access where user_id=u.id)
    and not exists(select from public.treasury_portal_access where user_id=u.id)) as available
  from auth.users u left join public.profiles p on p.id=u.id
  left join public.foundation_teachers t on t.id=u.id
  left join public.outreach_workers o on o.user_id=u.id
  left join public.followup_leads f on f.user_id=u.id
  left join public.pastorate_assignments a on a.user_id=u.id and a.active
  left join public.member_profile_intake m on m.user_id=u.id and m.reviewed_at is not null
  where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()
 ), eligible as (
  select d.*,count(*) over (partition by lower(trim(name)))>1 as ambiguous from directory d
  where nullif(trim(name),'') is not null and position('@' in name)=0
 )
 select jsonb_build_object(
  'people',coalesce((select jsonb_agg(to_jsonb(e) order by e.name,e.id) from eligible e),'[]'),
  'departments',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'head',h.leader_id)
    order by d.name,d.id) from public.departments d left join workspace_private.department_heads h on h.department_id=d.id
    where nullif(trim(d.name),'') is not null),'[]'),
  'routes',coalesce((select jsonb_agg(jsonb_build_object('worker',worker_id,'leader',leader_id,'department',department_id)
    order by worker_id) from duty_absence_private.routes),'[]'),
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'date',starts_on,'teacher',teacher_id)
    order by starts_on desc,id) from public.foundation_classes),'[]'),
  'welfare',(select pastor_id from workspace_private.welfare_pastor)
 ) into snapshot;
 return snapshot || jsonb_build_object('revision',md5(snapshot::text));
end $$;

create function public.leadership_save(p_revision text,p_action text,p_person uuid,
 p_target uuid default null,p_workers uuid[] default '{}',p_date date default null,p_title text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; person jsonb; address text; worker uuid;
begin
 if preparation_private.lead() is not true or public.staff_workspace() is distinct from 'pastor' then
  raise exception 'Lead Pastor required' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtext('pulse-leadership'));
 if p_action='department' then
  lock table duty_absence_private.routes in share row exclusive mode;
 elsif p_action='class' then
  perform 1 from public.foundation_classes where id=p_target for update;
 elsif p_action='welfare' then
  perform 1 from public.pastorate_assignments where user_id=p_person for update;
 elsif p_action in ('lead','release') then
  perform 1 from public.outreach_workers where user_id=p_person for update;
  perform 1 from public.followup_leads where user_id=p_person for update;
 end if;
 snapshot:=public.leadership_state();
 if p_revision is distinct from snapshot->>'revision' then
  raise exception 'Assignments changed' using errcode='40001';
 end if;
 select value into person from jsonb_array_elements(snapshot->'people') where value->>'id'=p_person::text;
 if p_person is null then
  if p_action not in ('welfare','department') then raise exception 'Choose a person'; end if;
 elsif person is null or (person->>'ambiguous')::boolean then
  raise exception 'Choose a verified person with a distinct name' using errcode='22023';
 end if;
 case p_action
 when 'teacher','outreach' then
  if (person->>'available')::boolean is not true then raise exception 'Check existing assignment'; end if;
  select email into strict address from auth.users where id=p_person and email_confirmed_at is not null
   and email is not null and coalesce(banned_until,'-infinity')<=now() for update;
  if p_action='teacher' then
   if p_date is null or p_date>(now() at time zone 'Africa/Lagos')::date then raise exception 'Check training date'; end if;
   perform public.register_foundation_teacher(address,person->>'name',p_date);
  else
   perform public.register_outreach_worker(address,person->>'name');
  end if;
 when 'class' then
  if (person->>'teacher')::boolean is not true then raise exception 'Choose a trained teacher'; end if;
  if p_target is null then
   if nullif(trim(p_title),'') is null or length(p_title)>160 or p_date is null or extract(dow from p_date)<>0 then
    raise exception 'Check class name and Sunday';
   end if;
   insert into public.foundation_classes(title,starts_on,teacher_id) values(trim(p_title),p_date,p_person);
  else
   update public.foundation_classes set teacher_id=p_person where id=p_target;
   if not found then raise exception 'Choose an existing class'; end if;
  end if;
 when 'lead','release' then
  perform public.followup_lead_set(p_person,p_action='lead');
 when 'welfare' then
  if p_person is null then
   delete from workspace_private.welfare_pastor;
  else
   if (person->>'pastor')::boolean is not true then raise exception 'Choose an active pastor'; end if;
   insert into workspace_private.welfare_pastor(pastor_id,appointed_by) values(p_person,auth.uid())
    on conflict(singleton) do update set pastor_id=excluded.pastor_id,appointed_by=auth.uid(),appointed_at=now();
  end if;
 when 'department' then
  if not exists(select from jsonb_array_elements(snapshot->'departments') d where d->>'id'=p_target::text)
   or p_workers is null then raise exception 'Choose a department and confirm workers'; end if;
  if p_person is null and cardinality(p_workers)>0 then raise exception 'Choose a leader'; end if;
  if p_person is not null and (person->>'named')::boolean is not true then raise exception 'Profile name required'; end if;
  foreach worker in array p_workers loop
   if worker=p_person or not exists(select from jsonb_array_elements(snapshot->'people') w
     where w->>'id'=worker::text and (w->>'ambiguous')::boolean=false)
    or exists(select from duty_absence_private.routes r where r.worker_id=worker and r.department_id is distinct from p_target)
   then raise exception 'Check worker or existing route' using errcode='22023'; end if;
  end loop;
  delete from duty_absence_private.routes where department_id=p_target;
  if p_person is null then
   delete from workspace_private.department_heads where department_id=p_target;
  else
   insert into workspace_private.department_heads(department_id,leader_id,appointed_by) values(p_target,p_person,auth.uid())
    on conflict(department_id) do update set leader_id=excluded.leader_id,appointed_by=auth.uid(),appointed_at=now();
   insert into duty_absence_private.routes(worker_id,leader_id,department_id)
    select w,p_person,p_target from unnest(p_workers) as w;
  end if;
 else raise exception 'Unknown assignment' using errcode='22023';
 end case;
 return public.leadership_state();
end $$;

revoke all on function public.leadership_state(), public.leadership_save(text,text,uuid,uuid,uuid[],date,text),
 public.my_welfare_role() from public,anon,authenticated;
grant execute on function public.leadership_state(), public.leadership_save(text,text,uuid,uuid,uuid[],date,text),
 public.my_welfare_role() to authenticated;
commit;
