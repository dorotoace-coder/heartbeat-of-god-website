begin;

-- Training is independent of ministry records. No exercise values or answer history are stored.
create table workspace_private.practice_progress (
  worker uuid not null references auth.users(id) on delete cascade,
  department text not null check (department in ('Media','Attendance','Treasury','Pastorate','Foundation School','Evangelism','Follow-up')),
  started_at timestamptz not null default now(),
  practised_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  score smallint check (score between 0 and 2),
  completed_at timestamptz,
  primary key(worker, department),
  check ((attempts = 0) = (score is null)),
  check (attempts = 0 or practised_at is not null),
  check ((completed_at is not null) = coalesce(score = 2, false))
);
alter table workspace_private.practice_progress enable row level security;
revoke all on workspace_private.practice_progress from public, anon, authenticated;

-- Current assignments drive both access and the not-started list. Outreach has two distinct exercises.
create view workspace_private.practice_roster as
select a.worker,a.department
from (
  select user_id as worker, 'Media' as department from public.media_vault_staff
  union all select user_id,'Attendance' from public.service_attendance_access where can_submit
  union all select distinct user_id,'Treasury' from public.treasury_portal_access where office='treasury_leader'
  union all select user_id,'Pastorate' from public.pastorate_assignments where active
  union all select id,'Foundation School' from public.foundation_teachers
  union all select user_id,'Evangelism' from public.outreach_workers
  union all select user_id,'Follow-up' from public.outreach_workers
) a join auth.users u on u.id=a.worker
where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now();
revoke all on workspace_private.practice_roster from public,anon,authenticated;

create function workspace_private.practice(p_department text, p_action text, p_choices text[], p_attempt integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  progress workspace_private.practice_progress;
  expected text[];
  points integer;
  ws text := public.staff_workspace();
begin
  if me is null or not exists(select from workspace_private.practice_roster r
     where r.worker=me and r.department=p_department)
     or (p_department <> 'Pastorate' and ws is distinct from 'pastor' and ws is distinct from
        case p_department when 'Foundation School' then 'school' when 'Follow-up' then 'evangelism' else lower(p_department) end)
  then raise exception 'Current assignment required' using errcode='42501'; end if;

  if p_action='start' then
    insert into workspace_private.practice_progress(worker,department)
    values(me,p_department) on conflict do nothing;
  end if;
  select * into progress from workspace_private.practice_progress
    where worker=me and department=p_department for update;
  if p_action is null or p_action not in ('status','start','practice','assess') then
    raise exception 'Unknown action';
  end if;
  if p_action in ('practice','assess') then
    if progress.worker is null then raise exception 'Start practice first'; end if;
    if (array_length(p_choices,1)=2 and array_ndims(p_choices)=1 and array_lower(p_choices,1)=1
        and p_choices[1] in ('a','b','c') and p_choices[2] in ('a','b','c')) is not true
    then raise exception 'Select both answers'; end if;
    -- Two practice decisions followed by two assessed decisions.
    expected := case p_department
      when 'Media' then array['b','c','b','a']
      when 'Attendance' then array['a','c','b','c']
      when 'Treasury' then array['c','b','a','b']
      when 'Pastorate' then array['b','a','c','a']
      when 'Foundation School' then array['c','a','b','b']
      when 'Evangelism' then array['a','b','c','b']
      when 'Follow-up' then array['b','c','a','c']
    end;
    if p_action='practice' then
      if p_choices = expected[1:2] and progress.practised_at is null then
        update workspace_private.practice_progress set practised_at=now()
          where worker=me and department=p_department returning * into progress;
      end if;
    elsif progress.practised_at is null then
      raise exception 'Complete practice first';
    elsif progress.completed_at is null and progress.attempts=p_attempt then
      -- A retry of the same submission cannot count twice or undo completion.
      points := (p_choices[1]=expected[3])::integer + (p_choices[2]=expected[4])::integer;
      update workspace_private.practice_progress set score=points, attempts=attempts+1,
        completed_at=case when points=2 then now() end
        where worker=me and department=p_department returning * into progress;
    end if;
  end if;
  return to_jsonb(progress)-'worker';
end $$;

create function workspace_private.practice_report() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or preparation_private.lead() is not true or public.staff_workspace() is distinct from 'pastor'
    or not exists(select from auth.users where id=auth.uid() and email_confirmed_at is not null and coalesce(banned_until,'-infinity')<=now())
  then raise exception 'Lead Pastor required' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'name',case when label like '%@%' then 'Name unavailable' else label end,
    'department',department,'started_at',started_at,'practised_at',practised_at,
    'attempts',coalesce(attempts,0),'score',score,'completed_at',completed_at
  ) order by department,label),'[]'::jsonb) from (
    select coalesce(nullif(trim(p.full_name),''),t.full_name,o.full_name,a.display_name,'Name unavailable') label,
      r.department,g.started_at,g.practised_at,g.attempts,g.score,g.completed_at
    from workspace_private.practice_roster r
    left join public.profiles p on p.id=r.worker
    left join public.foundation_teachers t on t.id=r.worker
    left join public.outreach_workers o on o.user_id=r.worker
    left join public.pastorate_assignments a on a.user_id=r.worker and a.active
    left join workspace_private.practice_progress g using(worker,department)
  ) rows_for_review);
end $$;

create function public.workspace_practice(p_department text,p_action text default 'status',p_choices text[] default null,p_attempt integer default null)
returns jsonb language sql security invoker set search_path='' as $$
  select workspace_private.practice(p_department,p_action,p_choices,p_attempt)
$$;
create function public.workspace_practice_report() returns jsonb language sql stable security invoker set search_path='' as $$
  select workspace_private.practice_report()
$$;
revoke all on function workspace_private.practice(text,text,text[],integer),workspace_private.practice_report(),
  public.workspace_practice(text,text,text[],integer),public.workspace_practice_report() from public,anon,authenticated;
grant execute on function workspace_private.practice(text,text,text[],integer),workspace_private.practice_report(),
  public.workspace_practice(text,text,text[],integer),public.workspace_practice_report() to authenticated;
commit;
