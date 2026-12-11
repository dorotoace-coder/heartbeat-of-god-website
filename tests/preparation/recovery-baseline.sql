-- Run only against the pre-fix function to record a genuine reproduction.
select public.test_denied($q$select public.preparation_command(md5('audit-rejected-done')::uuid,'status',md5('audit-service')::uuid,md5('audit-rejected')::uuid,1,'{"status":"done"}')$q$,'REPRODUCED closed rejected request blocks completion');
select public.test_denied($q$select public.preparation_command(md5('audit-voided-done')::uuid,'status',md5('audit-service')::uuid,md5('audit-voided')::uuid,1,'{"status":"done"}')$q$,'REPRODUCED closed voided request blocks completion');
select set_config('request.jwt.claim.sub',md5('treasurer')::uuid::text,false);
select public.test_denied($q$select public.preparation_create_expense(md5('audit-replace-link')::uuid,md5('audit-service')::uuid,md5('audit-replace')::uuid,1,md5('audit-replacement')::uuid,md5('church')::uuid,'cash','other')$q$,'REPRODUCED unreleased voided request cannot be replaced');
reset role;
select public.test_assert(not exists(select 1 from public.treasury_expenses where id=md5('audit-replacement')::uuid),'failed replacement rolls back its ledger insertion');

set role authenticated;
select set_config('request.jwt.claim.sub',md5('treasurer')::uuid::text,false);
select public.treasury_pay_expense(md5('audit-expense-direct')::uuid,null,'Fictional legacy receipt');
select public.test_assert((select status='paid' from public.treasury_expenses where id=md5('audit-expense-direct')::uuid),'REPRODUCED direct Treasury path bypasses missing preparation evidence');
reset role;
