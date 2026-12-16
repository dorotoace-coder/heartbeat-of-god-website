begin;

-- Return one destination. Never send the operational lists, reasons or amounts to Home.
create function workspace_private.home_action()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
  return (
    with candidates as (
      select t.service_id, t.id::text as target,
        case when t.owner_id=actor then 'reply' else 'backup' end as kind,
        least(t.due_at,p.service_at) as deadline
      from preparation_private.tasks t join preparation_private.plans p using(service_id)
      where not p.cancelled and not t.cancelled and t.status<>'done'
        and ((t.owner_id=actor and t.response='pending')
          or (t.backup_id=actor and t.backup_response='pending'))
        and not exists(select from duty_absence_private.notices n
          where n.worker_id=actor and n.service_id=t.service_id)
      union all
      select n.service_id,n.id::text,
        case when n.acknowledged_at is null then 'acknowledge'
          when cover.accepted then 'confirm' else 'invite' end,
        p.service_at
      from duty_absence_private.routes r
      join duty_absence_private.notices n using(worker_id)
      join preparation_private.plans p on p.service_id=n.service_id
      left join lateral (
        select bool_or(t.backup_id is not null and t.backup_response='accepted') as accepted
        from duty_absence_private.duties d join preparation_private.tasks t on t.id=d.task_id
        where d.notice_id=n.id and t.service_id=n.service_id and t.owner_id=n.worker_id
          and not t.cancelled and t.status<>'done'
          and (t.backup_id is null or t.backup_response<>'pending')
          and not exists(select from preparation_private.funding f where f.task_id=t.id and f.released_at is not null)
      ) cover on true
      where r.leader_id=actor and not p.cancelled
        and (n.acknowledged_at is null or cover.accepted is not null)
      union all
      select r.service_id,r.department,'report',null::timestamptz
      from department_report_private.reports r where r.reporter_id=actor and r.submitted_at is null
    )
    select jsonb_build_object('kind',c.kind,'target',c.target,'service',s.id,
      'date',s.service_date,'time',to_char(s.service_time,'HH24:MI'))
    from candidates c join public.pulse_services s on s.id=c.service_id
    left join preparation_private.plans p on p.service_id=c.service_id
    where not coalesce(p.cancelled,false) and case when c.kind='report'
      then (s.service_date+s.service_time) at time zone 'Africa/Lagos'<=now()
      else p.service_at>now() and p.service_at=(s.service_date+s.service_time) at time zone 'Africa/Lagos' end
    order by case when c.kind in ('acknowledge','confirm','invite') then 0
      when c.kind='report' then 2 else 1 end,
      c.deadline,s.service_date,s.service_time,c.service_id,c.target
    limit 1
  );
end $$;

create function public.home_action() returns jsonb language sql stable security invoker set search_path='' as $$
  select workspace_private.home_action()
$$;
revoke all on function workspace_private.home_action(), public.home_action() from public,anon;
grant execute on function workspace_private.home_action(), public.home_action() to authenticated;
commit;
