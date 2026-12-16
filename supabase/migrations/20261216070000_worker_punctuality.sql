begin;

-- Notices and human decisions only. Recompute lateness from current attendance.
create table preparation_private.arrival_events (
  seq bigint generated always as identity primary key,
  service_id uuid not null references public.pulse_services,
  worker uuid not null references auth.users,
  actor uuid not null references auth.users,
  recorded_at timestamptz not null default now(),
  action text not null check(action in ('eta','emergency','excuse','count','conversation','plan','resolved')),
  eta time,
  check((actor=worker)=(action in ('eta','emergency'))),
  check((action='eta')=(eta is not null))
);
create index arrival_history on preparation_private.arrival_events(worker,service_id,seq desc);
alter table preparation_private.arrival_events enable row level security;
revoke all on preparation_private.arrival_events from public,anon,authenticated;

create table preparation_private.arrival_orientation (
 worker uuid primary key references auth.users on delete cascade,
 completed_at timestamptz not null default now()
);
alter table preparation_private.arrival_orientation enable row level security;
revoke all on preparation_private.arrival_orientation from public,anon,authenticated;

-- The earliest agreed arrival is the reporting time, even with multiple duties.
create view preparation_private.arrival_review as
with expected as (
  select t.owner_id worker,t.service_id,s.service_date,s.title,min(t.arrival_at) due
  from preparation_private.tasks t
  join preparation_private.plans p using(service_id)
  join public.pulse_services s on s.id=t.service_id
  where not t.cancelled and not p.cancelled and t.response='accepted'
    and p.service_at=(s.service_date+s.service_time) at time zone 'Africa/Lagos'
    and (t.arrival_at at time zone 'Africa/Lagos')::date=s.service_date
    and (s.service_date between (now() at time zone 'Africa/Lagos')::date-29 and (now() at time zone 'Africa/Lagos')::date
      or exists(select from preparation_private.arrival_events a where a.worker=t.owner_id and a.service_id=t.service_id
        and a.action in ('plan','emergency') and not exists (
          select from preparation_private.arrival_events b where b.worker=a.worker and b.service_id=a.service_id and b.seq>a.seq
          and ((a.action='plan' and b.action='resolved') or (a.action='emergency' and b.action in ('count','excuse'))))))
    and (t.owner_id=auth.uid() or preparation_private.lead() is true or exists(
      select from duty_absence_private.routes r where r.worker_id=t.owner_id and r.leader_id=auth.uid()))
  group by t.owner_id,t.service_id,s.service_date,s.title
), observed as (
  select e.*,coalesce(l.display_name,(select full_name from public.profiles where id=e.worker)) display_name,
    e.service_date>=(now() at time zone 'Africa/Lagos')::date-29 recent,c.arrived_at,decision.action decision,notice.eta,review.action review,
    (e.service_date=(now() at time zone 'Africa/Lagos')::date and c.arrived_at is null) today,
    coalesce(date_trunc('minute',c.arrived_at)>date_trunc('minute',e.due),false) late
  from expected e
  left join public.training_learners l on l.user_id=e.worker and l.active
  left join public.worker_service_checkins c on c.service_id=e.service_id and c.learner_id=l.id
    and (c.arrived_at at time zone 'Africa/Lagos')::date=e.service_date and c.arrived_at<=now()
  left join lateral (select action from preparation_private.arrival_events
    where worker=e.worker and service_id=e.service_id and action in ('emergency','excuse','count') order by seq desc limit 1) decision on true
  left join lateral (select eta from preparation_private.arrival_events
    where worker=e.worker and service_id=e.service_id and action='eta' order by seq desc limit 1) notice on true
  left join lateral (select action from preparation_private.arrival_events
    where worker=e.worker and service_id=e.service_id and action in ('conversation','plan','resolved') order by seq desc limit 1) review on true
)
select o.*,count(*) filter(where recent and late and coalesce(decision,'count')='count') over(partition by worker) strikes
from observed o;
revoke all on preparation_private.arrival_review from public,anon,authenticated;

create function preparation_private.punctuality(p_action text,p_service uuid,p_worker uuid,p_eta time)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  pastor boolean:=preparation_private.lead() is true;
  row_state preparation_private.arrival_review;
begin
  if me is null or not exists(select from auth.users where id=me and email_confirmed_at is not null
    and coalesce(banned_until,'-infinity')<=now() and deleted_at is null) then raise insufficient_privilege; end if;
  if p_action='check_in_on_arrival' and exists(select from public.training_learners where user_id=me and active) then
    insert into preparation_private.arrival_orientation(worker) values(me) on conflict do nothing;
  elsif p_action is distinct from 'read' then
    perform pg_advisory_xact_lock(hashtextextended(p_worker::text,0));
    select * into row_state from preparation_private.arrival_review where worker=p_worker and service_id=p_service;
    if not found then raise insufficient_privilege; end if;
    if (case
      when me=p_worker and p_action='eta' then row_state.today and p_eta is not null
        and p_eta<time '24:00' and (row_state.service_date+p_eta) at time zone 'Africa/Lagos'>greatest(now(),row_state.due)
      when me=p_worker and p_action='emergency' then (row_state.today or row_state.late) and row_state.decision is null
      when me<>p_worker and p_action='excuse' then (row_state.recent and row_state.late and row_state.strikes>=2) or row_state.decision='emergency'
      when me<>p_worker and p_action='count' then row_state.decision in ('emergency','excuse')
      when me<>p_worker and pastor and p_action='resolved' then row_state.review='plan'
      when me<>p_worker and row_state.recent and row_state.late and coalesce(row_state.decision,'count')='count' then
        case when p_action='conversation' then row_state.strikes>=3 and row_state.review is null
          when p_action='plan' then pastor and row_state.strikes>=4 and coalesce(row_state.review,'') in ('','conversation')
          else false end
      else false end) is not true then raise insufficient_privilege; end if;
    insert into preparation_private.arrival_events(service_id,worker,actor,action,eta)
      values(p_service,p_worker,me,p_action,p_eta);
  end if;
  return jsonb_build_object('pastor',pastor,
    'lesson',exists(select from public.training_learners where user_id=me and active)
      and not exists(select from preparation_private.arrival_orientation where worker=me),'rows',coalesce((
    select jsonb_agg(jsonb_build_object(
      'worker',worker,'mine',worker=me,'name',display_name,'service',service_id,'title',title,
      'date',service_date,'due',to_char(due at time zone 'Africa/Lagos','HH24:MI'),
      'arrival',to_char(arrived_at at time zone 'Africa/Lagos','HH24:MI'),
      'today',today,'eta',case when today then to_char(eta,'HH24:MI') end,
      'recent',recent,'decision',decision,'late',late,'total',strikes,'review',review
    ) order by service_date desc,due desc,service_id)
    from preparation_private.arrival_review
    where (worker=me and (today or arrived_at is not null or decision='emergency'))
       or (today and eta is not null) or decision='emergency'
       or (review='plan' and pastor) or (recent and late and (strikes>=2 or decision='excuse'))
  ),'[]'));
end $$;
create function public.worker_punctuality(p_action text default 'read',p_service uuid default null,p_worker uuid default null,p_eta time default null)
returns jsonb language sql security invoker set search_path='' as $$
 select preparation_private.punctuality(p_action,p_service,p_worker,p_eta)
$$;
revoke all on function public.worker_punctuality(text,uuid,uuid,time),preparation_private.punctuality(text,uuid,uuid,time) from public,anon,authenticated;
grant execute on function public.worker_punctuality(text,uuid,uuid,time),preparation_private.punctuality(text,uuid,uuid,time) to authenticated;
commit;
