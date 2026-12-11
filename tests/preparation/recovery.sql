select public.preparation_command(md5('audit-rejected-done')::uuid,'status',md5('audit-service')::uuid,md5('audit-rejected')::uuid,1,'{"status":"done"}');
select public.preparation_command(md5('audit-voided-done')::uuid,'status',md5('audit-service')::uuid,md5('audit-voided')::uuid,1,'{"status":"done"}');
select set_config('request.jwt.claim.sub',md5('other')::uuid::text,false);
select public.test_denied($q$select public.preparation_command(md5('audit-forge')::uuid,'status',md5('audit-service')::uuid,md5('audit-voided')::uuid,2,'{"status":"done"}')$q$,'closed funding does not grant another worker control');
select set_config('request.jwt.claim.sub',md5('treasurer')::uuid::text,false);
select public.preparation_create_expense(md5('audit-replace-link')::uuid,md5('audit-service')::uuid,md5('audit-replace')::uuid,1,md5('audit-replacement')::uuid,md5('church')::uuid,'cash','other');
select public.preparation_create_expense(md5('audit-replace-link')::uuid,md5('audit-service')::uuid,md5('audit-replace')::uuid,1,md5('audit-replacement')::uuid,md5('church')::uuid,'cash','other');
select public.test_denied($q$select public.preparation_command(md5('audit-new-release')::uuid,'release',md5('audit-service')::uuid,md5('audit-replace')::uuid,2,'{"reference":"Fictional handover"}')$q$,'replacement needs fresh independent approval before release');
select public.test_denied($q$select public.preparation_create_expense(md5('audit-advance-link')::uuid,md5('audit-service')::uuid,md5('audit-advance')::uuid,1,md5('audit-advance-replacement')::uuid,md5('church')::uuid,'cash','other')$q$,'released advance still needs its actual receipt before replacement');
reset role;
select public.test_assert((select count(*)=2 from preparation_private.tasks where id in(md5('audit-rejected')::uuid,md5('audit-voided')::uuid) and status='done'),'closed unreleased funding no longer prevents completed work');
select public.test_assert((select count(*)=2 from preparation_private.expense_links where task_id=md5('audit-replace')::uuid),'old and replacement links are retained exactly once on retries');
select public.test_assert((select count(*)=1 from public.treasury_expenses where id=md5('audit-replacement')::uuid),'replacement retries do not duplicate expenses');
select public.test_assert(not exists(select 1 from public.treasury_expenses where id=md5('audit-advance-replacement')::uuid),'blocked replacement leaves no orphan expense');
select public.test_assert(not exists(select 1 from public.treasury_expenses where id in(md5('audit-expense-rejected')::uuid,md5('audit-expense-voided')::uuid,md5('audit-replacement')::uuid) and status='paid'),'closing a duty does not mark any expense paid');

set role authenticated;
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.test_denied($q$select public.preparation_command(md5('audit-target')::uuid,'plan',md5('audit-service')::uuid,md5('unrelated-target')::uuid,1,'{"coordinator_email":"other@example.test"}')$q$,'plan changes cannot mislabel their audit target');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub',md5('treasurer')::uuid::text,false);
select public.test_denied($q$select public.treasury_pay_expense(md5('audit-expense-direct')::uuid,null,'Fictional legacy receipt')$q$,'direct Treasury payment cannot bypass preparation receipt evidence');
select public.treasury_pay_expense(md5('audit-unlinked')::uuid,null,'Fictional normal Treasury receipt');
select public.test_assert((select status='paid' from public.treasury_expenses where id=md5('audit-unlinked')::uuid),'unlinked Treasury payment retains its existing workflow');
reset role;
select public.test_assert((select status='approved' from public.treasury_expenses where id=md5('audit-expense-direct')::uuid),'denied linked payment leaves the financial record unchanged');
select public.test_assert(not has_function_privilege('authenticated','preparation_private.guard_linked_payment()','execute'),'payment evidence trigger has no direct authenticated entry');
