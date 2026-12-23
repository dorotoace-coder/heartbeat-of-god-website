-- Disposable bootstrap only.
alter table auth.users add column phone text, add column phone_change text, add column phone_confirmed_at timestamptz;
update auth.users set phone=repeat('1',11),phone_confirmed_at=now() where id=md5('worker')::uuid;
insert into preparation_private.plans(service_id,coordinator_id,service_at)
 select id,md5('coordinator')::uuid,(service_date+service_time) at time zone 'Africa/Lagos' from public.pulse_services;
insert into preparation_private.tasks(id,service_id,title,category,owner_id,due_at)
 values(md5('task')::uuid,md5('service')::uuid,'Test duty','people',md5('worker')::uuid,now()+interval '1 day');
