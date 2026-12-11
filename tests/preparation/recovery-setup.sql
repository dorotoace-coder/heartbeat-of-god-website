-- Independent fictional cases; no production identities or financial entries.
reset role;
insert into public.pulse_services values(md5('audit-service')::uuid,'Fictional recovery',(now() at time zone 'Africa/Lagos')::date+9,'09:00');
insert into preparation_private.plans(service_id,coordinator_id,service_at) select id,md5('coordinator')::uuid,(service_date+service_time) at time zone 'Africa/Lagos' from public.pulse_services where id=md5('audit-service')::uuid;
insert into preparation_private.tasks(id,service_id,title,category,owner_id,due_at,response) select md5('audit-'||x)::uuid,md5('audit-service')::uuid,'Fictional recovery '||x,'facilities',md5('worker')::uuid,now()+interval '8 days','accepted' from unnest(array['rejected','voided','replace','advance','direct']) x;
insert into public.treasury_expenses(id,church_id,amount,currency,status,requested_by) select md5('audit-expense-'||x)::uuid,md5('church')::uuid,10000,'NGN',case when x='rejected' then 'rejected'::public.expense_status else 'voided'::public.expense_status end,md5('treasurer')::uuid from unnest(array['rejected','voided','replace','advance','direct']) x;
insert into preparation_private.funding(task_id,requested_by,amount,currency,expense_id) select md5('audit-'||x)::uuid,md5('worker')::uuid,10000,'NGN',md5('audit-expense-'||x)::uuid from unnest(array['rejected','voided','replace','advance','direct']) x;
insert into preparation_private.expense_links(expense_id,task_id,linked_by) select expense_id,task_id,md5('treasurer')::uuid from preparation_private.funding where task_id in (select md5('audit-'||x)::uuid from unnest(array['rejected','voided','replace','advance','direct']) x);
update public.treasury_expenses set status='approved' where id=md5('audit-expense-direct')::uuid;
insert into public.treasury_expenses(id,church_id,amount,currency,status,requested_by) values(md5('audit-unlinked')::uuid,md5('church')::uuid,10000,'NGN','approved',md5('treasurer')::uuid);
update preparation_private.funding set released_by=md5('treasurer')::uuid,released_to=md5('worker')::uuid,released_at=now(),release_ref='Fictional handover' where task_id=md5('audit-advance')::uuid;
set role authenticated;
select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false);
