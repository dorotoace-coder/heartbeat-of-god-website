\set ON_ERROR_STOP on
do $$begin if current_database() !~ '^training_' then raise exception 'Use a disposable local training database'; end if;end$$;
reset role;
insert into public.events(name,recurrence,event_date) values
 ('Sunday Celebration Service','weekly',(((now() at time zone 'Africa/Lagos')::date-14)+time '09:00') at time zone 'Africa/Lagos');
insert into public.service_attendance_access(user_id,can_submit) values ('22222222-2222-4222-8222-222222222222',true);
insert into public.treasury_portal_access values ('44444444-4444-4444-8444-444444444444','treasury_leader');
insert into public.pulse_help_guides select id,jsonb_build_object('id',id,'steps','[]'::jsonb) from unnest(array['attendance','profile','treasury','all-guides']) id;
insert into storage.objects values('pulse-help','treasury/clip.mp4'),('pulse-help','attendance/clip.mp4'),('pulse-help','all-guides/team.pdf');
set role authenticated;
set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
select public.test_assert((select count(*)=2 from public.pulse_help_guides),'recorder gets own attendance guide and member help');
select public.test_assert((select count(*)=1 and min(name)='attendance/clip.mp4' from storage.objects),'only assigned recording file available');
select public.test_assert((select count(*)=3 from public.attendance_service_choices()),'three real weekly occurrences available including today');
select public.test_assert((select count(*)=0 from public.pulse_services),'opening the picker never writes the calendar');
insert into public.service_attendance(service_date,service_time,men,women,children,first_timers)
 select service_date,service_time,2,3,1,1 from public.attendance_service_choices() order by service_date desc limit 1;
select public.test_assert((select count(*)=1 from public.pulse_services),'saving materialises exactly one service');
select public.test_assert((select count(*)=1 from public.attendance_service_choices() where recorded),'saved occurrence is marked once');
select public.test_error($q$insert into public.service_attendance(service_date,service_time,men,women,children,first_timers) select service_date,service_time,1,1,1,0 from public.attendance_service_choices() where recorded$q$,'duplicate key');
select public.test_error($q$insert into public.service_attendance(service_date,service_time,men,women,children,first_timers) values(current_date,'23:59',1,1,1,0)$q$,'foreign key');
select public.test_error($q$insert into public.pulse_services(title,service_date,service_time) values('Unscheduled',current_date,'17:00')$q$,'row-level security');
set request.jwt.claim.sub='44444444-4444-4444-8444-444444444444';
select public.test_assert((select count(*)=1 and min(name)='treasury/clip.mp4' from storage.objects),'Treasury seat can read its own clip');
select public.test_assert((select count(*)=0 from public.attendance_service_choices()),'Treasury alone cannot submit attendance');
set request.jwt.claim.sub='55555555-5555-4555-8555-555555555555';
select public.test_assert((select count(*)=1 and min(id)='profile' from public.pulse_help_guides),'ordinary member sees general help only');
select public.test_assert((select count(*)=0 from storage.objects),'member cannot download a department clip');
set role anon;
select public.test_assert((select count(*)=0 from storage.objects),'anonymous user cannot download departmental help');
reset role;
