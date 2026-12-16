begin;

-- Keep the previous Home contract available to older clients during rollout.
-- Derive reminders from current records so a resolution or reassignment retires them.
create function workspace_private.home_reminder()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  result jsonb;
  lead boolean := coalesce(preparation_private.lead(),false);
begin
  if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
  with upcoming as (
    select p.service_id,p.service_at,p.coordinator_id,s.service_date
    from preparation_private.plans p join public.pulse_services s on s.id=p.service_id
    where not p.cancelled and p.service_at>now()
      and p.service_at=(s.service_date+s.service_time) at time zone 'Africa/Lagos'
  ), candidates as (
    -- A duty pastor can review an overdue notice. Management stays with the leader.
    select u.service_id,n.id::text as target,
      case when n.acknowledged_at is null then 'noticeReview' else 'coverReview' end as kind,
      0 as urgency,u.service_at as deadline
    from duty_absence_private.notices n join upcoming u using(service_id)
    left join duty_absence_private.routes r on r.worker_id=n.worker_id
    where r.leader_id is distinct from actor
      and (n.acknowledged_at is null or exists (
        select from duty_absence_private.duties d join preparation_private.tasks t on t.id=d.task_id
        where d.notice_id=n.id and t.service_id=n.service_id and t.owner_id=n.worker_id
          and not t.cancelled and t.status<>'done'
      ))
      and (duty_absence_private.is_duty_pastor(u.service_id) or
        (lead and not exists(select from duty_report_private.reports dr where dr.service_id=u.service_id
          and duty_report_private.eligible(dr.pastor_id))))
      and now()>=least(n.created_at+interval '12 hours',
        case when extract(isodow from u.service_date)=7
          then ((u.service_date-1)+time '18:00') at time zone 'Africa/Lagos'
          else u.service_at end)
    union all
    select u.service_id,t.id::text,
      case when t.owner_id=actor then 'prepare'
           when t.status='blocked' then 'blocked' else 'overdue' end,
      case when t.owner_id<>actor then 1 when t.due_at<=now() then 2 else 4 end,t.due_at
    from preparation_private.tasks t join upcoming u using(service_id)
    where not t.cancelled and t.status<>'done' and (
      (t.owner_id=actor and t.response='accepted' and t.status<>'blocked'
        and t.due_at<=now()+interval '24 hours')
      or (u.coordinator_id=actor and t.owner_id<>actor and t.response<>'declined'
        and (t.status='blocked' or t.due_at<=now())))
      and not exists(select from duty_absence_private.notices n
        where n.worker_id=t.owner_id and n.service_id=t.service_id)
    union all
    select r.service_id,r.department,'reportReview',5,d.due
    from department_report_private.reports r join public.pulse_services s on s.id=r.service_id
    left join preparation_private.plans p on p.service_id=r.service_id
    cross join lateral (select greatest(r.assigned_at,
      (s.service_date+s.service_time) at time zone 'Africa/Lagos')+interval '24 hours' as due) d
    where r.submitted_at is null and r.reporter_id<>actor and d.due<=now()
      and not coalesce(p.cancelled,false)
      and (p.service_at is null or p.service_at=(s.service_date+s.service_time) at time zone 'Africa/Lagos')
      and (s.service_date >= (now() at time zone 'Africa/Lagos')::date-30
        or exists(select from duty_report_private.reports dr where dr.service_id=r.service_id))
      and (duty_absence_private.is_duty_pastor(r.service_id) or
        (lead and not exists(select from duty_report_private.reports dr where dr.service_id=r.service_id
          and duty_report_private.eligible(dr.pastor_id))))
  ), current_action as materialized (
    select workspace_private.home_action() as item
  ), ranked as (
    select * from candidates
    union all
    select (item->>'service')::uuid,item->>'target',item->>'kind',
      case when item->>'kind' in ('acknowledge','confirm','invite') then 0
           when item->>'kind'='report' then 5 else 3 end,null::timestamptz
    from current_action where item is not null
  )
  select jsonb_build_object('kind',c.kind,'target',c.target,'service',s.id,
    'date',s.service_date,'time',to_char(s.service_time,'HH24:MI'),
    'due',c.deadline,'urgent',c.urgency<3 or c.kind='reportReview')
  into result
  from ranked c join public.pulse_services s on s.id=c.service_id
  order by c.urgency,c.deadline nulls last,c.service_id,c.target limit 1;
  return result;
end $$;

create function public.home_reminder() returns jsonb language sql stable security invoker set search_path='' as $$
  select workspace_private.home_reminder()
$$;
revoke all on function workspace_private.home_reminder(),public.home_reminder() from public,anon;
grant execute on function workspace_private.home_reminder(),public.home_reminder() to authenticated;
commit;
