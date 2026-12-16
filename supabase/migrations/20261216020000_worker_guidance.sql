begin;

-- Each revision is independent. Acknowledging a prompt never awards course credit.
create table workspace_private.guidance_receipts (
  worker uuid references auth.users(id) on delete cascade,
  department text,
  kind text check (kind in ('tour','course')),
  revision integer not null check (revision > 0),
  remind_after timestamptz,
  primary key(worker,department,kind,revision)
);
alter table workspace_private.guidance_receipts enable row level security;
revoke all on workspace_private.guidance_receipts from public,anon,authenticated;

-- Bump only the affected tour version when its workflow changes.
create view workspace_private.worker_guidance as
with topics(department,workspace,route,module,tour_version) as (values
  ('Attendance','attendance','attendance',null,1),
  ('Foundation School','school','school','foundation',1),
  ('Media','media','media','media',1),
  ('Treasury','treasury','treasury','treasury',1),
  ('Pastorate','pastor','pastorate','ministers',1),
  ('Follow-up','evangelism','followup','follow-up',1),
  ('Evangelism','evangelism','evangelism','evangelism',1)
)
select r.worker,r.department,t.route,item.kind,item.revision,item.course
from workspace_private.practice_roster r join topics t using(department)
cross join lateral (
  select 'tour' as kind,t.tour_version as revision,null::text as course
  where t.tour_version > 1 or not exists (
    select from workspace_private.practice_progress p where p.worker=r.worker and p.department=r.department
  )
  union all
  select 'course',m.revision,m.id from public.training_modules m
  where m.id=t.module and m.status='published'
    and training_private.assigned_module(m.id)
    and not exists (
      select from public.training_progress p join public.training_learners l on l.id=p.learner_id
      where l.user_id=r.worker and p.module_id=m.id and p.revision=m.revision
        and (p.quiz_passed or p.approved_at is not null)
    )
) item
where r.worker=auth.uid()
  and (public.staff_workspace() in (t.workspace,'pastor') or r.department='Pastorate');
revoke all on workspace_private.worker_guidance from public,anon,authenticated;

create function workspace_private.guidance(p_action text,p_department text,p_kind text,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_action='next' then
    return (
      select jsonb_build_object('department',g.department,'kind',g.kind,'revision',g.revision,
        'course',g.course,'route',g.route)
      from workspace_private.worker_guidance g
      left join workspace_private.guidance_receipts a using(worker,department,kind,revision)
      where g.worker=me and (a.worker is null or a.remind_after<=now())
      order by (g.kind='tour') desc,g.department,g.revision desc limit 1
    );
  end if;
  if p_action is null or p_action not in ('later','reviewed') or not exists (
    select from workspace_private.worker_guidance g where g.worker=me and g.department=p_department
      and g.kind=p_kind and g.revision=p_revision
  ) then raise exception 'Guidance no longer available' using errcode='42501'; end if;
  insert into workspace_private.guidance_receipts as a(worker,department,kind,revision,remind_after)
  values(me,p_department,p_kind,p_revision,case when p_action='later' then now()+interval '24 hours' end)
  on conflict(worker,department,kind,revision) do update set remind_after=excluded.remind_after
    where a.remind_after is not null;
  return 'true'::jsonb;
end $$;

create function public.worker_guidance(p_action text,p_department text default null,p_kind text default null,p_revision integer default null)
returns jsonb language sql security invoker set search_path='' as $$
  select workspace_private.guidance(p_action,p_department,p_kind,p_revision)
$$;
revoke all on function workspace_private.guidance(text,text,text,integer), public.worker_guidance(text,text,text,integer) from public,anon;
grant execute on function workspace_private.guidance(text,text,text,integer), public.worker_guidance(text,text,text,integer) to authenticated;
commit;
