-- Only permission errors count. A broken function or a missing fixture must fail the test.
create function public.expect_denial(statement text) returns void language plpgsql security invoker as $$
begin
 execute statement;
 raise exception 'Expected permission denial for %', split_part(statement,'(',1);
exception when insufficient_privilege then return;
end $$;

insert into auth.users(id,email_confirmed_at)
 select md5(label)::uuid,now() from unnest(array['member','removed','unrelated','delegate']) label
 on conflict do nothing;
insert into public.profiles(id,role) select id,'manager' from auth.users on conflict do nothing;
update public.profiles set role='pastor' where id=md5('lead')::uuid;
insert into public.outreach_workers(user_id)
 select md5(label)::uuid from unnest(array['removed','unrelated','delegate']) label;
-- Exercise revocation, including a stale profile role.
insert into public.followup_leads(user_id,active,assigned_by)
 values(md5('removed')::uuid,true,md5('lead')::uuid);
update public.followup_leads set active=false where user_id=md5('removed')::uuid;
insert into public.pastorate_assignments(user_id,active) values(md5('removed')::uuid,false);
create or replace function public.staff_workspace() returns text language sql stable as $$
 select case when auth.uid()=md5('lead')::uuid then 'pastor'
 when auth.uid() in (md5('worker')::uuid,md5('unrelated')::uuid) then 'evangelism' end
$$;
-- Exercise a missing entitlement in the underlying service helper.
create or replace function training_private.is_lead_pastor() returns boolean language sql stable as $$
 select case when auth.uid()=md5('lead')::uuid then true end
$$;
insert into public.congregation_people(id,full_name)
 select md5(label)::uuid,label from unnest(array['open','next_step','no_response']) label;
insert into public.newcomer_followups(id,person_id,kind,contact_permission,name_key,status,created_by,closed_at,review_state)
 select md5(label)::uuid,md5(label)::uuid,'first_timer',true,label,label,md5('lead')::uuid,
 case when label='no_response' then now() end,case when label='no_response' then 'awaiting' end
 from unnest(array['open','next_step','no_response']) label;
insert into public.outreach_contacts(id,assigned_to,followup_date)
 values(md5('assigned')::uuid,md5('worker')::uuid,current_date),(md5('unassigned')::uuid,null,current_date);
insert into public.inquiries(full_name,email,type,confidential) values('fixture','','test',true);
insert into public.events(name,event_date) values('fixture',now());
insert into public.feed_the_future_reports(period_start,period_label,published) values(current_date,'fixture',true);
insert into public.sermons(title,preacher,publication_status,video_url) values('fixture','fixture','published','https://example.invalid/fixture');

create temp table fixture_contact as select email from auth.users where id=md5('worker')::uuid;
grant select on fixture_contact to authenticated;
set role authenticated;
do $$
declare
 actor text;
 service uuid:=md5('sunday-0')::uuid;
 contact text;
begin
 perform set_config('request.jwt.claim.sub',md5('lead')::uuid::text,true);
 perform public.duty_report_save(service,0,'assign',md5('coordinator')::uuid);
 perform public.followup_lead_set(md5('delegate')::uuid,true);
 if (select count(*) from public.inquiries)<>1 then raise exception 'Pastoral inquiry missing'; end if;
 update public.events set name='edited';
 if not found then raise exception 'Event edit rejected'; end if;
 update public.sermons set title='edited';
 if not found then raise exception 'Sermon edit rejected'; end if;
 update public.feed_the_future_reports set period_label='edited';
 if not found then raise exception 'Report edit rejected'; end if;
 perform public.duty_absence_action('route',md5('worker')::uuid);
 perform public.save_department_service_report(service,'media','assign',
   (select email from fixture_contact));
 perform public.member_absence_flags();

 foreach actor in array array['member','removed','unrelated'] loop
  perform set_config('request.jwt.claim.sub',md5(actor)::uuid::text,true);
  if newcomer_private.is_pastoral() is distinct from false or newcomer_private.is_lead() is distinct from false
     or exists(select from public.newcomer_followup_board()) or exists(select from public.newcomer_followups)
     or exists(select from public.inquiries) then raise exception 'Unexpected read for %',actor; end if;
  perform public.expect_denial($q$select public.followup_lead_set(md5('worker')::uuid,true)$q$);
  perform public.expect_denial($q$select public.newcomer_assign(gen_random_uuid(),md5('open')::uuid,md5('worker')::uuid,1)$q$);
  perform public.expect_denial($q$select public.newcomer_hand_on(gen_random_uuid(),md5('next_step')::uuid,'department',null,1)$q$);
  perform public.expect_denial($q$select public.newcomer_review(gen_random_uuid(),md5('no_response')::uuid,'keep_closed',null,1)$q$);
  perform public.expect_denial('select * from public.newcomer_attention()');
  if actor<>'unrelated' then perform public.expect_denial('select public.newcomer_followup_summary()'); end if;
  perform public.expect_denial($q$select public.newcomer_record(gen_random_uuid(),md5('open')::uuid,'call','no_answer',null)$q$);
  perform public.expect_denial($q$select public.newcomer_set_next_step(gen_random_uuid(),md5('open')::uuid,'visit',null,current_date)$q$);
  perform public.expect_denial($q$select public.newcomer_next_step_done(gen_random_uuid(),md5('open')::uuid,'done')$q$);
  perform public.expect_denial($q$select public.newcomer_close_no_response(gen_random_uuid(),md5('open')::uuid,null)$q$);
  foreach contact in array array['assigned','unassigned'] loop
   perform public.expect_denial(format('select public.complete_outreach_followup(md5(%L)::uuid)',contact));
   perform public.expect_denial(format($q$select public.assign_outreach_followup(md5(%L)::uuid,md5('delegate')::uuid)$q$,contact));
   perform public.expect_denial(format($q$select public.record_outreach_followup(gen_random_uuid(),md5(%L)::uuid,'completed','done',null,null)$q$,contact));
  end loop;
  if public.duty_reports(service)->'services' is distinct from '[]'::jsonb
    or public.duty_absences()->'lead' is distinct from 'false'::jsonb
    or public.member_absence_flags() is not null then raise exception 'Unexpected oversight'; end if;
  perform public.expect_denial($q$select public.duty_report_save(md5('sunday-0')::uuid,1,'assign',md5('coordinator')::uuid)$q$);
  perform public.expect_denial($q$select public.duty_absence_action('route',md5('worker')::uuid)$q$);
  perform public.expect_denial('select public.set_duty_absence_leader(null,null)');
  perform public.expect_denial($q$select public.member_absences(md5('sunday-0')::uuid)$q$);
  perform public.expect_denial($q$select public.save_member_absence(md5('sunday-0')::uuid,md5('member')::uuid)$q$);
  perform public.expect_denial($q$select public.department_service_reports(md5('sunday-0')::uuid)$q$);
  perform public.expect_denial($q$select public.save_department_service_report(md5('sunday-0')::uuid,'media','assign')$q$);
  perform public.expect_denial($q$select public.save_department_service_report(md5('sunday-0')::uuid,'media','remove')$q$);
  perform public.expect_denial($q$insert into public.events(name,event_date) values('test',now())$q$);
  perform public.expect_denial($q$insert into public.sermons(title,preacher) values('test','test')$q$);
  perform public.expect_denial($q$insert into public.feed_the_future_reports(period_start,period_label) values(current_date,'test')$q$);
  update public.events set name='forbidden';
  if found then raise exception 'Event update permitted'; end if;
  update public.sermons set title='forbidden';
  if found then raise exception 'Sermon update permitted'; end if;
  update public.feed_the_future_reports set period_label='forbidden';
  if found then raise exception 'Feed update permitted'; end if;
  delete from public.events;
  if found then raise exception 'Event delete permitted'; end if;
  delete from public.sermons;
  if found then raise exception 'Sermon delete permitted'; end if;
  delete from public.feed_the_future_reports;
  if found then raise exception 'Feed delete permitted'; end if;
 end loop;

 perform set_config('request.jwt.claim.sub',md5('delegate')::uuid::text,true);
 if newcomer_private.is_lead() is not true or newcomer_private.is_pastoral() is not false then
  raise exception 'Delegation changed';
 end if;
 perform public.expect_denial($q$select public.followup_lead_set(md5('worker')::uuid,true)$q$);
 perform public.newcomer_attention();
 perform public.newcomer_followup_summary();
 perform public.newcomer_assign(gen_random_uuid(),md5('open')::uuid,md5('worker')::uuid,1);
 perform public.newcomer_hand_on(gen_random_uuid(),md5('next_step')::uuid,'department',null,1);
 perform public.newcomer_review(gen_random_uuid(),md5('no_response')::uuid,'keep_closed',null,1);
 perform set_config('request.jwt.claim.sub',md5('worker')::uuid::text,true);
 perform public.record_outreach_followup(gen_random_uuid(),md5('assigned')::uuid,'completed','done',null,null);
 perform set_config('request.jwt.claim.sub',md5('lead')::uuid::text,true);
 perform public.assign_outreach_followup(md5('unassigned')::uuid,md5('worker')::uuid);
 perform public.complete_outreach_followup(md5('unassigned')::uuid);
 perform set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,true);
 perform public.member_absences(service);
 perform public.save_member_absence(service,md5('member')::uuid);
 if jsonb_array_length(public.department_service_reports(service)->'reports')<>1 then
  raise exception 'Missing assigned department';
 end if;
end $$;
reset role;
