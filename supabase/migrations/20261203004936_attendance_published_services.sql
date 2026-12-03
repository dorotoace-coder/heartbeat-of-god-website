begin;
create schema if not exists attendance_private;
revoke all on schema attendance_private from public;
grant usage on schema attendance_private to authenticated;

-- Only these two established Akute weekly services feed the headcount picker.
-- Use the published start and end, in Lagos time. One-off services remain schedulable.
create function attendance_private.weekly_services()
returns table(title text, service_date date, service_time time)
language sql stable security invoker set search_path='' as $$
  with dates as (
    select (now() at time zone 'Africa/Lagos')::date - n as day from generate_series(0,55) n
  ), weekly as (
    select name, event_date at time zone 'Africa/Lagos' as start_at,
      end_date at time zone 'Africa/Lagos' as end_at from public.events
    where recurrence='weekly' and name in ('Sunday Celebration Service','Wednesday Live')
  )
  select distinct w.name,d.day,w.start_at::time from weekly w cross join dates d
  where d.day >= w.start_at::date and (d.day-w.start_at::date)%7=0
    and (w.end_at is null or d.day+w.start_at::time <= w.end_at)
    and extract(second from w.start_at)=0
    and not exists(select 1 from public.pulse_services s where s.service_date=d.day and
      (s.service_time=w.start_at::time or lower(trim(s.title))=lower(w.name)
        or (w.name='Sunday Celebration Service' and lower(trim(s.title))='sunday service')))
$$;
revoke all on function attendance_private.weekly_services() from public;
grant execute on function attendance_private.weekly_services() to authenticated;

create function public.attendance_service_choices()
returns table(id text,title text,service_date date,service_time time, recorded boolean)
language sql stable security invoker set search_path='' as $$
  with choices as (
    select s.title,s.service_date,s.service_time from public.pulse_services s
    where s.service_date <= (now() at time zone 'Africa/Lagos')::date
    union all select * from attendance_private.weekly_services()
  )
  select (c.service_date::text || '/' || c.service_time::text), c.title,c.service_date,c.service_time,
    exists(select 1 from public.service_attendance a where (a.service_date,a.service_time)=(c.service_date,c.service_time))
  from choices c where exists(select 1 from public.service_attendance_access where user_id=auth.uid() and can_submit)
  order by c.service_date desc,c.service_time desc limit 90
$$;
revoke all on function public.attendance_service_choices() from public,anon;
grant execute on function public.attendance_service_choices() to authenticated;

-- The FK still requires one real shared service. Materialise only a matching published
-- occurrence, atomically with the submitted report. No general scheduling grant.
create function attendance_private.attach_scheduled_service() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and new.submitted_by=auth.uid() and exists(
    select 1 from public.service_attendance_access where user_id=auth.uid() and can_submit
  ) and not exists(select 1 from public.pulse_services s where
      (s.service_date,s.service_time)=(new.service_date,new.service_time)) then
    insert into public.pulse_services(title,service_date,service_time)
    select w.title,w.service_date,w.service_time from attendance_private.weekly_services() w
    where (w.service_date,w.service_time)=(new.service_date,new.service_time)
    on conflict(service_date,service_time) do nothing;
  end if;
  return new;
end $$;
revoke all on function attendance_private.attach_scheduled_service() from public,anon,authenticated;
create trigger attendance_attach_service before insert on public.service_attendance
for each row execute function attendance_private.attach_scheduled_service();
commit;
