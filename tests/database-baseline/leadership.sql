-- Fictional accounts only. Exercised after both clean and upgraded installs.
begin;
insert into auth.users(id,email,email_confirmed_at,banned_until)
 select md5(k)::uuid,k||'@example.test',case when k<>'pending' then now() end,case when k='blocked' then now()+interval '1 day' end
 from unnest(array['owner','admin','pastor','inactive','worker','helper','head','backup','teacher','second','follow','pending','blocked','twin','other']) k;
insert into public.profiles(id,full_name,role)
 select id,case when split_part(email,'@',1)='other' then 'twin' else split_part(email,'@',1) end,
 (case when split_part(email,'@',1) in ('owner','admin') then 'owner' else 'leader' end)::public.app_role
 from auth.users where email like '%@example.test';
insert into workspace_private.lead_pastors values(md5('owner')::uuid);
insert into public.pastorate_assignments(user_id,display_name,responsibility,assignment,review_on,active,approved_by)
 select md5(k)::uuid,k,'service','test only',current_date,k='pastor',md5('owner')::uuid from unnest(array['pastor','inactive']) k;
insert into public.departments(id,name) values(md5('team')::uuid,'Fixture team'),(md5('another')::uuid,'Other team');
insert into public.foundation_teachers values(md5('second')::uuid,'second',current_date);
create function pg_temp.expect_true(ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Leadership assertion failed'; end if; end $$;
create function pg_temp.denied(stmt text,expected text) returns void language plpgsql as $$
begin
 begin execute stmt;
 exception when others then if sqlstate=expected then return; else raise; end if; end;
 raise exception 'Unexpected access or invalid save';
end $$;
insert into public.service_attendance_access(user_id,can_submit) values(md5('owner')::uuid,true);
insert into public.pulse_services(id,title,service_date,service_time)
 values(md5('existing-slot')::uuid,'Fixture',current_date+65,'09:12');
insert into duty_absence_private.notices(service_id,worker_id,reason)
 values(md5('existing-slot')::uuid,md5('helper')::uuid,'other');
set local role authenticated;
do $$
declare actor text; s jsonb; rev text; target uuid:=md5('team')::uuid; head uuid:=md5('head')::uuid;
 worker uuid:=md5('worker')::uuid; helper uuid:=md5('helper')::uuid; backup uuid:=md5('backup')::uuid;
 teacher uuid:=md5('teacher')::uuid; follow uuid:=md5('follow')::uuid; pastor uuid:=md5('pastor')::uuid;
begin
 foreach actor in array array['','worker','admin','pastor'] loop
  perform set_config('request.jwt.claim.sub',case when actor='' then '' else md5(actor)::uuid::text end,true);
  perform pg_temp.denied('select public.schedule_service_series(null,null,null)','42501');
  perform pg_temp.denied('select public.leadership_state()','42501');
  perform pg_temp.denied('select public.pulse_people_index()','42501');
  perform pg_temp.denied('select public.leadership_save(null,''welfare'',null)','42501');
  perform pg_temp.denied('select * from workspace_private.department_heads','42501');
  perform pg_temp.expect_true(not public.my_welfare_role());
 end loop;
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 perform pg_temp.expect_true((select count(*)=2 from jsonb_array_elements(public.pulse_people_index()) x where x->>'full_name'='twin'));
 perform pg_temp.expect_true(not exists(select from jsonb_array_elements(public.pulse_people_index()) x where x->>'full_name' in ('pending','blocked')));
 perform pg_temp.expect_true(exists(select from jsonb_array_elements(public.pulse_people_index()) x where x->>'user_id'=teacher::text and x->>'email' is not null and x->>'person_id' is null));
 s:=jsonb_build_array(jsonb_build_object('day',current_date+51,'person',worker),jsonb_build_object('day',current_date+58,'person',helper));
 perform pg_temp.expect_true(public.schedule_service_series('Fixture','09:12',s)=2);
 perform pg_temp.denied(format('select public.schedule_service_series(''Fixture'',''09:12'',%L)',s),'40001');
 perform pg_temp.denied(format('select public.schedule_service_series(''Fixture'',''09:12'',%L)',jsonb_set(s,'{0,day}',to_jsonb(current_date+44))),'40001');
 perform pg_temp.expect_true(not exists(select from public.pulse_services where service_date=current_date+44 and service_time='09:12'));
 perform pg_temp.expect_true((select count(*)=2 from jsonb_array_elements(public.preparation_state()->'tasks') t where t->>'coordinator_duty'='true' and t->>'response'='pending' and t->>'title'='Coordinate service preparation'));
 select t into s from jsonb_array_elements(public.preparation_state()->'tasks') t where t->>'owner_id'=worker::text limit 1;
 perform set_config('request.jwt.claim.sub',worker::text,true);
 perform public.preparation_command(gen_random_uuid(),'respond',(s->>'service_id')::uuid,(s->>'id')::uuid,1,'{"response":"accepted"}');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 perform public.preparation_command(gen_random_uuid(),'plan',(s->>'service_id')::uuid,(s->>'service_id')::uuid,1,'{"coordinator_email":"helper@example.test"}');
 perform pg_temp.expect_true(exists(select from jsonb_array_elements(public.preparation_state()->'tasks') t where t->>'id'=s->>'id' and t->>'response'='pending' and t->>'owner_id'=helper::text));
 s:=jsonb_build_array(jsonb_build_object('day',current_date+65,'person',helper,'existing',md5('existing-slot')::uuid));
 perform pg_temp.denied(format('select public.schedule_service_series(''Fixture'',''09:12'',%L)',s),'22023');
 perform pg_temp.expect_true(public.schedule_service_series('Fixture','09:12',jsonb_set(s,'{0,person}',to_jsonb(worker)))=1);
 s:=public.leadership_state(); rev:=s->>'revision';
 perform pg_temp.expect_true(s::text not like '%@%' and s::text not like '%blocked%' and s::text not like '%pending%');
 foreach actor in array array['pending','blocked','twin','other'] loop
  perform pg_temp.denied(format('select public.leadership_save(%L,''department'',%L,%L)',rev,md5(actor)::uuid,target),'22023');
 end loop;
 perform pg_temp.denied(format('select public.leadership_save(%L,''welfare'',%L)',rev,md5('inactive')::uuid),'P0001');
 perform pg_temp.denied(format('select public.leadership_save(%L,''lead'',%L)',rev,worker),'HB055');
 perform pg_temp.denied(format('select public.leadership_save(%L,''department'',%L,%L,array[%L::uuid])',rev,head,target,head),'22023');
 s:=public.leadership_save(rev,'department',head,target,array[worker,helper]);
 perform pg_temp.expect_true(jsonb_array_length(s->'routes')=2 and exists(select from jsonb_array_elements(public.newcomer_referral_options()) x where x->>'account'=head::text));
 perform pg_temp.denied(format('select public.leadership_save(%L,''department'',null,%L)',rev,target),'40001');
 perform pg_temp.denied(format('select public.leadership_save(%L,''department'',%L,%L,array[%L::uuid])',s->>'revision',backup,md5('another')::uuid,worker),'22023');
 s:=public.leadership_save(s->>'revision','department',backup,target,array[worker,helper]);
 perform pg_temp.expect_true((select count(*)=2 from jsonb_array_elements(s->'routes') r where r->>'leader'=backup::text));
 perform public.set_duty_absence_leader('helper'||'@example.test','head'||'@example.test');
 s:=public.leadership_state();
 s:=public.leadership_save(s->>'revision','department',null,target);
 perform pg_temp.expect_true(jsonb_array_length(s->'routes')=1 and s#>>'{routes,0,leader}'=head::text and s#>>'{routes,0,department}' is null);
 s:=public.leadership_save(s->>'revision','teacher',teacher,p_date=>current_date);
 s:=public.leadership_save(s->>'revision','class',teacher,p_date=>date '2027-01-10',p_title=>'Fixture');
 perform pg_temp.expect_true(s#>>'{classes,0,teacher}'=teacher::text);
 s:=public.leadership_save(s->>'revision','class',md5('second')::uuid,(s#>>'{classes,0,id}')::uuid);
 perform pg_temp.expect_true(s#>>'{classes,0,teacher}'=md5('second')::uuid::text);
 perform pg_temp.denied(format('select public.leadership_save(%L,''outreach'',%L)',s->>'revision',teacher),'P0001');
 s:=public.leadership_save(s->>'revision','outreach',follow);
 s:=public.leadership_save(s->>'revision','lead',follow);
 perform pg_temp.expect_true(exists(select from public.followup_leads where user_id=follow and active));
 perform pg_temp.denied(format('select public.leadership_save(%L,''teams'',%L,p_title=>''evangelism'')',s->>'revision',follow),'HB091');
 s:=public.leadership_save(s->>'revision','release',follow);
 perform pg_temp.expect_true(not exists(select from public.followup_leads where user_id=follow and active));
 perform set_config('request.jwt.claim.sub',follow::text,true);
 perform pg_temp.expect_true(public.staff_workspaces()=array['followup']);
 perform pg_temp.denied('select public.choose_staff_workspace(''evangelism'')','42501');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 s:=public.leadership_save(s->>'revision','teams',follow,p_title=>'both');
 perform set_config('request.jwt.claim.sub',follow::text,true);
 perform pg_temp.expect_true(public.staff_workspaces()=array['evangelism','followup']);
 perform public.choose_staff_workspace('followup');
 perform pg_temp.expect_true(public.staff_workspace()='followup');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 s:=public.leadership_save(s->>'revision','teams',follow,p_title=>'evangelism');
 perform set_config('request.jwt.claim.sub',follow::text,true);
 perform pg_temp.expect_true(public.staff_workspaces()=array['evangelism'] and public.staff_workspace()='evangelism');
 perform pg_temp.denied('select public.choose_staff_workspace(''followup'')','42501');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 s:=public.leadership_save(s->>'revision','welfare',pastor);
 perform pg_temp.expect_true(s->>'welfare'=pastor::text and not public.my_welfare_role());
 perform set_config('request.jwt.claim.sub',pastor::text,true);
 perform pg_temp.expect_true(public.my_welfare_role());
 perform pg_temp.denied('select public.leadership_state()','42501');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 update public.pastorate_assignments set active=false where user_id=pastor;
 perform pg_temp.expect_true(public.leadership_state()->>'welfare' is null);
end $$;
rollback;
