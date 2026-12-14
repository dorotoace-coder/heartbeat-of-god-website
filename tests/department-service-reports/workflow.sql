insert into public.pulse_services values(md5('past service')::uuid,'Fictional past service',current_date-1,'09:00');
set role anon;
select public.test_denied('select public.department_service_reports()','anonymous read denied');
set role authenticated;
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.duty_report_save(md5('past service')::uuid,0,'assign',md5('coordinator')::uuid);
select public.save_department_service_report(md5('past service')::uuid,'media','assign','worker@example.test');
select public.save_department_service_report(md5('past service')::uuid,'choir','assign','backup@example.test');
select public.save_department_service_report(md5('service')::uuid,'media','assign','worker@example.test');
select public.test_assert(jsonb_array_length(public.department_service_reports(md5('past service')::uuid)->'reports')=2,'only configured departments are expected');
select public.save_department_service_report(md5('past service')::uuid,'choir','remove');
select public.test_assert(jsonb_array_length(public.department_service_reports(md5('past service')::uuid)->'reports')=1,'outstanding expectation can be removed');

select set_config('request.jwt.claim.sub',md5('other')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.department_service_reports()->'reports')=0,'unassigned reporter sees no reports');
select public.test_denied('select * from department_report_private.reports','direct reads denied');
select public.test_denied($q$select public.department_service_reports(md5('past service')::uuid)$q$,'unassigned pastoral view denied');
select public.test_denied($q$select public.save_department_service_report(md5('past service')::uuid,'media','submit',p_answers=>'{"check":true}')$q$,'unassigned submission denied');
select set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,false);
select public.test_assert(public.department_service_reports(md5('past service')::uuid)#>>'{reports,0,submitted}' is null,'duty pastor sees the outstanding report');
select public.test_denied($q$select public.save_department_service_report(md5('past service')::uuid,'media','assign','other@example.test')$q$,'duty pastor cannot change reporters');

select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,false);
select public.test_assert(jsonb_array_length(public.department_service_reports()->'reports')=2,'reporter sees assigned services');
select public.test_denied($q$select public.save_department_service_report(md5('service')::uuid,'media','submit',p_answers=>'{"check":true}')$q$,'upcoming service cannot submit');
select public.test_denied($q$select public.save_department_service_report(md5('past service')::uuid,'media','submit',p_answers=>'{"check":true,"count":-1}')$q$,'negative report count denied');
select public.test_denied($q$select public.save_department_service_report(md5('past service')::uuid,'media','submit',p_answers=>'{"check":true,"amount":100}')$q$,'unconfigured fields denied');
select public.save_department_service_report(md5('past service')::uuid,'media','submit',p_answers=>'{"check":false,"count":0,"extra":true}');
select public.save_department_service_report(md5('past service')::uuid,'media','submit',p_answers=>'{"check":false,"count":0,"extra":true}');
select public.test_denied($q$select public.save_department_service_report(md5('past service')::uuid,'media','submit',p_answers=>'{"check":true}')$q$,'submitted answers cannot be overwritten');

select set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,false);
select public.test_assert(public.department_service_reports(md5('past service')::uuid)#>>'{reports,0,submitted}' is not null,'duty pastor sees submitted report');
select public.test_assert(public.department_service_reports(md5('past service')::uuid)#>'{reports,0,answers}'='{"check":false,"count":0,"extra":true}'::jsonb,'No and zero preserved');
select set_config('request.jwt.claim.sub',md5('lead')::uuid::text,false);
select public.test_denied($q$select public.save_department_service_report(md5('past service')::uuid,'media','remove')$q$,'submitted report remains in service history');
