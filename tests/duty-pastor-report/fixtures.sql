alter table auth.users add column banned_until timestamptz;
create table public.pastorate_assignments(user_id uuid primary key,display_name text,active boolean);
insert into public.pastorate_assignments values (md5('coordinator')::uuid,'Fictional duty pastor',true);
create table public.service_attendance(service_date date, service_time time, location text, men integer,women integer,children integer,first_timers integer, primary key(location,service_date,service_time));
insert into public.service_attendance select service_date,service_time,'Akute',4,5,2,1 from public.pulse_services where id=md5('service')::uuid;
create table public.training_learners(id uuid primary key,user_id uuid,display_name text);
create table public.worker_service_checkins(learner_id uuid,service_id uuid,arrived_at timestamptz);
insert into public.training_learners values(md5('learner')::uuid,md5('backup')::uuid,'Fictional checked-in worker');
insert into public.worker_service_checkins select md5('learner')::uuid,id,(service_date+service_time) at time zone 'Africa/Lagos' + interval '15 minutes' from public.pulse_services where id=md5('service')::uuid;
create table public.treasury_income(id uuid primary key,pulse_service_id uuid,category text,reverses_id uuid,amount numeric);
insert into public.treasury_income values(md5('offering')::uuid,md5('service')::uuid,'sunday_offering',null,12345);
insert into preparation_private.plans(service_id,coordinator_id,service_at)
select id,md5('lead')::uuid,(service_date+service_time) at time zone 'Africa/Lagos' from public.pulse_services where id=md5('service')::uuid;
insert into preparation_private.tasks(id,service_id,title,category,owner_id,due_at,response)
values(md5('duty')::uuid,md5('service')::uuid,'Fictional duty','people',md5('worker')::uuid,now(),'accepted');
