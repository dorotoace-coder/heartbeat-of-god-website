set role anon;
select public.test_denied('select public.member_absence_flags()','anonymous flagged member access denied');
set role authenticated;
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.duty_report_save(md5('sunday-0')::uuid,0,'assign',md5('coordinator')::uuid);
select public.duty_report_save(md5('sunday-1')::uuid,0,'assign',md5('coordinator')::uuid);
select public.duty_report_save(md5('sunday-2')::uuid,0,'assign',md5('coordinator')::uuid);
select public.duty_report_save(md5('service')::uuid,0,'assign',md5('coordinator')::uuid);
select public.test_assert(jsonb_array_length(public.member_absence_flags())=0,'no flag inferred from service or headcount alone');

select set_config('request.jwt.claim.sub',md5('other')::uuid::text,false);
select public.test_denied($q$select public.member_absences(md5('sunday-0')::uuid)$q$,'unassigned account cannot browse members');
select public.test_assert(public.member_absence_flags() is null,'only Lead Pastor gets pattern flags');
select public.test_denied('select * from member_absence_private.entries','direct reads denied');

select set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,false);
select public.test_assert(public.member_absences(md5('sunday-0')::uuid,'member')#>>'{members,0,id}'=md5('member')::uuid::text,'assigned pastor can find member by name');
select public.test_assert(jsonb_array_length(public.member_absences(md5('sunday-0')::uuid,'visitor')->'members')=0,'visitor excluded from member picker');
select public.test_denied($q$select public.save_member_absence(md5('service')::uuid,md5('member')::uuid)$q$,'future services cannot record absences');
select public.test_denied($q$select public.save_member_absence(md5('sunday-0')::uuid,md5('visitor')::uuid)$q$,'visitor absence rejected server-side');
select public.test_denied($q$select public.save_member_absence(md5('sunday-0')::uuid,md5('member')::uuid,'sick',md5('worker')::uuid,false)$q$,'assignment without contact permission rejected');
select public.save_member_absence(md5('sunday-0')::uuid,md5('member')::uuid,'sick',md5('worker')::uuid,true);
select public.save_member_absence(md5('sunday-0')::uuid,md5('member')::uuid,'sick',md5('worker')::uuid,true);
select public.save_member_absence(md5('sunday-2')::uuid,md5('member')::uuid);

select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.member_absence_flags())=0,'a skipped Sunday cannot create a streak');
select set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,false);
select public.save_member_absence(md5('sunday-1')::uuid,md5('member')::uuid);
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.member_absence_flags())=1,'consecutive explicit Sunday absences flag the member');

select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false);
select public.test_assert((select count(*)=1 from public.ministry_followup_requests where kind='absentee'),'worker receives exactly one board task on retry');
select public.test_assert((select followup_date=(now() at time zone 'Africa/Lagos')::date+3 from public.ministry_followup_requests where kind='absentee'),'task due in three days');
select public.test_denied($q$select public.member_absences(md5('sunday-0')::uuid)$q$,'follow-up worker cannot read private reasons');

select set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,false);
select public.save_member_absence(md5('sunday-0')::uuid,md5('member')::uuid,p_correct=>true);
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.member_absence_flags())=0,'correction clears two-Sunday flag');
select public.test_assert((select closure_outcome='corrected' from public.ministry_followup_requests where kind='absentee'),'correction closes outstanding task');
