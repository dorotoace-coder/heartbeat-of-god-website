reset role;
update public.pastorate_assignments set active=true;
set role anon;
select public.test_denied('select public.duty_absences()','anonymous inbox denied');
set role authenticated;
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.duty_report_save(md5('service')::uuid,0,'assign',md5('coordinator')::uuid);
select public.set_duty_absence_leader('worker@example.test','reviewer@example.test');
select set_config('request.jwt.claim.sub',md5('other')::uuid::text,false);
select public.test_denied($q$select public.duty_absence_action('notice',md5('service')::uuid,'work')$q$,'unassigned worker cannot create notice');
select public.test_denied($q$select public.set_duty_absence_leader('worker@example.test','other@example.test')$q$,'only Lead Pastor can route notices');
select public.test_denied('select * from duty_absence_private.notices','raw notice table denied');

select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.duty_absences()->'services')=1,'worker sees assigned service');
select public.duty_absence_action('notice',md5('service')::uuid,'work');
select public.duty_absence_action('notice',md5('service')::uuid,'travel');
select public.test_assert(jsonb_array_length(public.duty_absences()->'notices')=1,'repeat notice is safe');
select public.test_assert(public.duty_absences()#>>'{notices,0,reason}'='work','worker sees original reason');
select public.test_assert(public.preparation_state()#>>'{tasks,0,response}'='declined','notice updates existing cover queue');
select public.preparation_command(gen_random_uuid(),'respond',md5('service')::uuid,md5('duty')::uuid,2,'{"response":"accepted"}');
select public.test_assert(public.preparation_state()#>>'{tasks,0,response}'='declined','old roster action preserves notice');

select set_config('request.jwt.claim.sub',md5('other')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.duty_absences()->'notices')=0,'unrelated user sees no notices');
select set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,false);
select public.test_assert(public.duty_absences()#>>'{notices,0,duties,0,status}'='needed','duty pastor sees uncovered duty');
select public.test_denied(format('select public.duty_absence_action(%L,%L)','acknowledge',public.duty_absences()#>>'{notices,0,id}'),'duty pastor cannot acknowledge on behalf of leader');
reset role;
update duty_absence_private.notices set created_at=now()-interval '13 hours';
set role authenticated;
select public.test_assert(public.duty_absences()#>>'{notices,0,overdue}'='true','overdue notice is visible to duty pastor');

select set_config('request.jwt.claim.sub',md5('reviewer')::uuid::text,false);
select public.test_assert(public.duty_absences()#>>'{notices,0,manage}'='true','routed leader can manage');
select public.test_assert(public.duty_absences()#>>'{notices,0,reason}' is null,'leader inbox keeps reason private');
select public.duty_absence_action('acknowledge',(public.duty_absences()#>>'{notices,0,id}')::uuid);
select public.duty_absence_action('invite',(public.duty_absences()#>>'{notices,0,id}')::uuid,'backup@example.test',md5('duty')::uuid);
select public.test_assert(public.duty_absences()#>>'{notices,0,duties,0,status}'='waiting','requested cover awaits acceptance');
select public.test_denied(format('select public.duty_absence_action(%L,%L,null,%L)','confirm',public.duty_absences()#>>'{notices,0,id}',md5('duty')::uuid),'cannot confirm before replacement responds');

select set_config('request.jwt.claim.sub',md5('backup')::uuid::text,false);
select public.preparation_command(gen_random_uuid(),'respond',md5('service')::uuid,md5('duty')::uuid,
 (public.preparation_state()#>>'{tasks,0,version}')::integer,'{"response":"accepted"}');
select set_config('request.jwt.claim.sub',md5('reviewer')::uuid::text,false);
select public.duty_absence_action('confirm',(public.duty_absences()#>>'{notices,0,id}')::uuid,null,md5('duty')::uuid);

select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false);
select public.test_assert(public.duty_absences()#>>'{notices,0,acknowledged}'='true','worker sees acknowledgment');
select public.test_assert(public.duty_absences()#>>'{notices,0,duties,0,status}'='covered','worker sees confirmed cover');
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.set_duty_absence_leader('worker@example.test',null);
select set_config('request.jwt.claim.sub',md5('reviewer')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.duty_absences()->'notices')=0,'removing routing revokes inbox access');
