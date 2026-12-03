begin;
create table workspace_private.service_events(event_id uuid primary key);
revoke all on workspace_private.service_events from public,anon,authenticated;
grant select on workspace_private.service_events to authenticated;
insert into workspace_private.service_events
select distinct id from public.events where recurrence='weekly'
 and name in ('Sunday Celebration Service','Wednesday Live');

create or replace function attendance_private.weekly_services()
returns table(title text,service_date date,service_time time)
language sql stable security invoker set search_path='' as $$
 with dates as (
   select (now() at time zone 'Africa/Lagos')::date-n as day from generate_series(0,55) n
 ), weekly as (
   select e.name,e.event_date at time zone 'Africa/Lagos' as start_at,
     e.end_date at time zone 'Africa/Lagos' as end_at from public.events e
   join workspace_private.service_events configured on configured.event_id=e.id
   where e.recurrence='weekly'
 )
 select distinct w.name,d.day,w.start_at::time from weekly w cross join dates d
 where d.day>=w.start_at::date and (d.day-w.start_at::date)%7=0
   and (w.end_at is null or d.day+w.start_at::time<=w.end_at)
   and extract(second from w.start_at)=0
   and not exists(select 1 from public.pulse_services s where s.service_date=d.day and
     (s.service_time=w.start_at::time or lower(trim(s.title))=lower(w.name)
       or (w.name='Sunday Celebration Service' and lower(trim(s.title))='sunday service')))
$$;

create function public.configure_service_event(p_event uuid,p_enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not training_private.is_lead_pastor() then
   raise exception 'Lead Pastor approval required' using errcode='42501';
 end if;
 if p_enabled then
   if not exists(select 1 from public.events e where e.id=p_event and e.recurrence='weekly'
     and extract(second from e.event_date)=0) then
     raise exception 'Choose a published weekly event with a whole-minute start' using errcode='22023';
   end if;
   insert into workspace_private.service_events values(p_event) on conflict do nothing;
 else delete from workspace_private.service_events where event_id=p_event;
 end if;
end $$;
revoke all on function public.configure_service_event(uuid,boolean) from public,anon;
grant execute on function public.configure_service_event(uuid,boolean) to authenticated;
-- All service forms receive the same real UUIDs. Published weekly occurrences
-- are materialised once, before selection, without granting scheduling authority.
create function public.shared_service_choices()
returns table(id uuid,title text,service_date date,service_time time,recorded boolean)
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not (
   exists(select 1 from public.service_attendance_access where user_id=auth.uid())
   or exists(select 1 from public.treasury_portal_access where user_id=auth.uid())
 ) then raise exception 'Service access required' using errcode='42501'; end if;
 insert into public.pulse_services(title,service_date,service_time)
 select w.title,w.service_date,w.service_time from attendance_private.weekly_services() w
 on conflict on constraint pulse_services_service_date_service_time_key do nothing;
 return query select s.id,s.title,s.service_date,s.service_time,
   case when exists(select 1 from public.service_attendance_access where user_id=auth.uid())
   then exists(select 1 from public.service_attendance a where (a.service_date,a.service_time)=(s.service_date,s.service_time))
   else false end
 from public.pulse_services s where s.service_date<=(now() at time zone 'Africa/Lagos')::date
 order by s.service_date desc,s.service_time desc limit 90;
end $$;
revoke all on function public.shared_service_choices() from public,anon;
grant execute on function public.shared_service_choices() to authenticated;
commit;
