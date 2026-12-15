create table public.events(id uuid primary key,name text,recurrence text,event_date timestamptz,end_date timestamptz);
create schema workspace_private;
create table workspace_private.service_events(event_id uuid primary key);
insert into public.events values(md5('weekly')::uuid,'Fictional weekly','weekly',
 (((now() at time zone 'Africa/Lagos')::date-14)+time '00:01') at time zone 'Africa/Lagos',null);
insert into workspace_private.service_events values(md5('weekly')::uuid);
create schema attendance_private;
create function attendance_private.weekly_services() returns table(title text,service_date date,service_time time)
language sql stable as $$
 select name,(now() at time zone 'Africa/Lagos')::date,time '00:01' from public.events where id=md5('weekly')::uuid
$$;
create schema cron;
create table cron.fixture_jobs(name text,schedule text,command text);
create function cron.schedule(text,text,text) returns bigint language sql as $$
 insert into cron.fixture_jobs values($1,$2,$3) returning 1::bigint
$$;
alter table public.pulse_services add unique(service_date,service_time);
alter table public.pulse_services alter column id set default gen_random_uuid();
