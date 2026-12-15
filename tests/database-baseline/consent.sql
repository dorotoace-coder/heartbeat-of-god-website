-- Synthetic end-to-end cases run after every migration on both histories.
begin;
insert into auth.users(id,email_confirmed_at)
 select md5(k)::uuid,now() from unnest(array['owner','learner','teacher','alternate','mentor','admin']) k;
insert into public.profiles(id,full_name,role)
 select md5(k)::uuid,k,'owner' from unnest(array['owner','admin']) k;
insert into workspace_private.lead_pastors values(md5('owner')::uuid);
insert into public.foundation_teachers values(md5('teacher')::uuid,'teacher',current_date),
 (md5('alternate')::uuid,'alternate',current_date);
insert into public.profiles(id,full_name,role) values(md5('mentor')::uuid,'mentor','leader');
insert into duty_absence_private.routes values(md5('learner')::uuid,md5('mentor')::uuid);
create function pg_temp.check_that(ok boolean,reason text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Failed: %',reason; end if; end $$;
create function pg_temp.reject(stmt text,expected text) returns void language plpgsql as $$
begin
 begin execute stmt;
 exception when others then if sqlstate=expected then return; else raise; end if; end;
 raise exception 'Expected rejection %',expected;
end $$;
set local role authenticated;
do $$
declare a uuid:=md5('first')::uuid; b uuid:=md5('second')::uuid; c uuid:=md5('third')::uuid;
 recipient uuid:=md5('teacher')::uuid;
 number_stub text:=repeat('1',10); result jsonb;
begin
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 perform public.newcomer_intake(a,'fixture',number_stub,null,null,current_date,false,'first_timer',false);
 perform pg_temp.reject(format('select newcomer_intake(%L,%L,%L,null,null,current_date,false,%L,true)',
  a,'fixture',number_stub,'first_timer'),'23505');
 result:=public.newcomer_intake(b,'other','00'||number_stub,null,null,null,false,'first_timer',true);
 perform pg_temp.check_that(result->>'outcome'='review' and not result ? 'status','shared number pending');
 perform pg_temp.check_that(result=public.newcomer_intake(b,'other','00'||number_stub,null,null,null,false,'first_timer',true),'retry');
 perform pg_temp.reject(format('select newcomer_intake(%L,%L,%L,null,null,null,false,%L,false)',
  b,'other','00'||number_stub,'first_timer'),'23505');
 perform pg_temp.reject(format('select newcomer_intake(%L,%L,%L,null,null,null,false,%L,true)',
  b,'other','00'||number_stub,'new_convert'),'23505');
 perform public.newcomer_intake(c,'fixture',null,null,null,current_date,false,'new_convert',true);
 perform pg_temp.check_that(jsonb_array_length(public.newcomer_match_queue())=2,'both match types pending');
 perform pg_temp.check_that(not exists(select from newcomer_registrations) and not exists(select from newcomer_checkpoints),'no implied consent');
 perform pg_temp.reject(format('select newcomer_resolve_match(%L,%L,null)',b,'different'),'42501');
 perform pg_temp.reject(format('select newcomer_resolve_match(%L,%L,false)',b,'different'),'42501');
 perform set_config('request.jwt.claim.sub',recipient::text,true);
 perform pg_temp.reject('select newcomer_match_queue()','42501');
 perform pg_temp.reject(format('select newcomer_resolve_match(%L,%L,true)',b,'different'),'42501');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 perform public.newcomer_resolve_match(c,'same',true);
 perform public.newcomer_resolve_match(b,'different',true);
 perform public.newcomer_resolve_match(b,'different',true);
 perform pg_temp.reject(format('select newcomer_resolve_match(%L,%L,true)',b,'same'),'HB052');
 perform pg_temp.check_that((select status='no_permission' and not contact_permission from newcomer_followups where id=a)
  and (select count(*)=3 from newcomer_checkpoints where followup_id=b)
  and (select count(*)=1 from newcomer_registrations where person_id=c and followup_id=a),'independent permission');
end $$;
reset role;
update public.newcomer_followups set status='next_step' where id=md5('second')::uuid;
set local role authenticated;
do $$
declare b uuid:=md5('second')::uuid; req uuid:=gen_random_uuid(); recipient uuid:=md5('teacher')::uuid;
begin
 perform pg_temp.reject(format('select newcomer_hand_on(gen_random_uuid(),%L,%L,null,1)',b,'department'),'HB051');
 perform pg_temp.reject(format('select newcomer_refer(%L,%L,%L,%L,1,null)',req,b,'foundation_school',recipient),'42501');
 perform pg_temp.reject(format('select newcomer_refer(%L,%L,%L,%L,1,true)',req,b,'department',recipient),'42501');
 perform public.newcomer_refer(req,b,'foundation_school',recipient,1,true);
 perform public.newcomer_refer(req,b,'foundation_school',recipient,1,true);
 perform pg_temp.check_that((select status='next_step' and closed_at is null from newcomer_followups where id=b)
  and jsonb_array_length(public.newcomer_referrals(true))=1,'waiting for receipt');
 perform pg_temp.reject(format('select newcomer_hand_on(gen_random_uuid(),%L,%L,null,2)',b,'settled_member'),'HB060');
 perform pg_temp.reject(format('select newcomer_answer_referral(%L,%L)',req,'accepted'),'42501');
 perform set_config('request.jwt.claim.sub',md5('alternate')::uuid::text,true);
 perform pg_temp.check_that(public.newcomer_referrals()='[]'::jsonb,'unrelated recipient');
 perform pg_temp.reject(format('select newcomer_answer_referral(%L,%L)',req,'accepted'),'42501');
 perform set_config('request.jwt.claim.sub',recipient::text,true);
 perform pg_temp.check_that(jsonb_array_length(public.newcomer_referrals())=1 and
  not (public.newcomer_referrals()->0 ?| array['phone','note','address']),'recipient projection');
 perform public.newcomer_answer_referral(req,'accepted');
 perform public.newcomer_answer_referral(req,'accepted');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 perform pg_temp.check_that((select status='handed_on' and closed_at is not null from newcomer_followups where id=b)
  and (select count(*)=1 from newcomer_followup_events where followup_id=b and entry='handed_on' and actor_id=recipient),'single receipt');
end $$;
reset role;
-- Losing a route must remove both visibility and authority, even with a saved link.
select set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
select public.newcomer_intake(md5('pending')::uuid,'pending',null,null,null,null,false,'first_timer',true);
update public.newcomer_followups set status='next_step' where id=md5('pending')::uuid;
set local role authenticated;
select public.newcomer_refer(md5('waiting')::uuid,md5('pending')::uuid,'department',md5('mentor')::uuid,1,true);
reset role;
delete from duty_absence_private.routes where leader_id=md5('mentor')::uuid;
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub',md5('mentor')::uuid::text,true);
 perform pg_temp.check_that(public.newcomer_referrals()='[]'::jsonb,'route removed');
 perform pg_temp.reject(format('select newcomer_answer_referral(%L,%L)',md5('waiting')::uuid,'accepted'),'42501');
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 perform public.newcomer_answer_referral(md5('waiting')::uuid,'withdrawn');
 perform pg_temp.check_that((select status='next_step' from newcomer_followups where id=md5('pending')::uuid),'withdraw keeps open');
 perform pg_temp.reject('select public.create_ministry_followup(gen_random_uuid(),''fixture'',null,''visitor'',current_date+1,null,true)','HB061');
 perform public.create_ministry_followup(gen_random_uuid(),'fixture',null,'ministry',current_date+1,null,true);
end $$;
reset role;
insert into public.training_learners(id,user_id,display_name) values(md5('placement')::uuid,md5('learner')::uuid,'fixture');
insert into public.training_placements(id,learner_id,stage,mentor_id,supervisor_id,assignment,review_on)
 values(md5('placement')::uuid,md5('placement')::uuid,'foundation',md5('mentor')::uuid,md5('owner')::uuid,'fixture',current_date);
insert into public.training_observations(placement_id,feedback,learner_visible)
 values(md5('placement')::uuid,'shared',true),(md5('placement')::uuid,'private',false);
insert into public.training_formation_reviews(placement_id,outcome,next_step)
 values(md5('placement')::uuid,'continue','private');
insert into public.inquiries(full_name,email,type,confidential) values('fixture','unused','fixture',true),('fixture','unused','fixture',false);
set local role authenticated;
do $$
begin
 perform pg_temp.check_that((select count(*)=2 from inquiries where type='fixture') and exists(select from training_formation_reviews),'lead review');
 perform set_config('request.jwt.claim.sub',md5('admin')::uuid::text,true);
 perform pg_temp.check_that((select count(*)=1 and bool_and(not confidential) from inquiries where type='fixture'),'staff inbox');
 update inquiries set status='reviewed' where confidential;
 if found then raise exception 'Private status writable'; end if;
 perform set_config('request.jwt.claim.sub',md5('learner')::uuid::text,true);
 perform pg_temp.check_that((select count(*)=1 and bool_and(learner_visible) from training_observations)
  and not exists(select from training_formation_reviews),'learner projection');
 perform pg_temp.reject('select * from newcomer_private.intakes','42501');
 perform pg_temp.reject('select * from newcomer_private.referrals','42501');
end $$;
reset role;
insert into public.pulse_services(id,title,service_date,service_time)
 values(md5('service')::uuid,'fixture',current_date-2,'09:00');
insert into department_report_private.reports(service_id,department,reporter_id,assigned_by)
 values(md5('service')::uuid,'prayer',md5('learner')::uuid,md5('owner')::uuid);
set local role authenticated;
do $$
declare service uuid:=md5('service')::uuid;
begin
 perform set_config('request.jwt.claim.sub',md5('learner')::uuid::text,true);
 begin
  perform public.save_department_service_report(service,'prayer','submit',null,'{"check":true,"notes":"fixture"}');
  raise exception 'Unexpected free text';
 exception when raise_exception then
  if sqlerrm<>'Use only the referral indicator' then raise; end if;
 end;
 perform public.save_department_service_report(service,'prayer','submit',null,'{"check":true,"extra":true}');
 perform pg_temp.check_that(public.department_service_reports()#>>'{reports,0,answers,extra}'='true','referral indicator');
end $$;
reset role;
update department_report_private.reports set answers=answers||'{"notes":"historical"}'::jsonb
 where service_id=md5('service')::uuid;
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 perform pg_temp.check_that((public.department_service_reports(md5('service')::uuid)#>'{reports,0,answers}')=
  '{"check":true,"extra":true}'::jsonb,'no historical prayer text');
end $$;
rollback;
