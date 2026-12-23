begin;
-- The SMS provider handles challenge codes. The pending number has one owner.
update auth.users set phone_change=repeat('2',11) where id=md5('worker')::uuid;
do $$
begin
  begin
    update auth.users set phone_change='+'||repeat('2',11) where id=md5('other')::uuid;
    raise exception 'Duplicate pending phone should be rejected';
  exception when unique_violation then null;
  end;
end $$;
update auth.users set phone_change='' where id=md5('worker')::uuid;

select test_assert(wa_private.refresh_drafts()=0,'no permission');
select set_config('fixture.verified',(select phone_confirmed_at::text from auth.users where id=md5('worker')::uuid),true);
set role anon;
select test_denied('select public.wa_preference(''guest'',true,0,auth.uid(),null)','no anonymous grants');
set role authenticated;
select set_config('request.jwt.claim.sub',md5('other')::uuid::text,true);
select test_denied('select public.wa_preference(''guest'',true,0,auth.uid(),null)','unverified phone');
select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,true);
select test_denied('select public.wa_preference(''duty'',true,0,auth.uid(),now()+interval ''1 day'')','stale verified phone');
select test_denied('select public.wa_preference(''duty'',false,0,md5(''other'')::uuid,null)','wrong account');
select test_denied('select * from wa_private.decisions','no raw permission access');
select test_denied('select wa_private.muse_summary(current_date)','no direct summary access');
select test_denied('select * from wa_private.review','no queue access');
select public.wa_preference('duty',true,0,auth.uid(),current_setting('fixture.verified')::timestamptz);
select test_assert((select active from public.wa_preferences() where purpose='duty'),'self consent');
select set_config('request.jwt.claim.sub',md5('other')::uuid::text,true);
select test_assert(not exists(select from public.wa_preferences()),'account isolation');
reset role;
select test_assert(wa_private.refresh_drafts()=1,'duty only');
select test_assert(wa_private.refresh_drafts()=0,'retry');
select test_assert((select state='awaiting_template' from wa_private.review),'held');
update preparation_private.tasks set version=2;
select test_assert(not exists(select from wa_private.review),'stale version');
select test_assert(wa_private.refresh_drafts()=1,'updated duty');
update preparation_private.tasks set owner_id=md5('other')::uuid;
select test_assert(not exists(select from wa_private.review),'reassignment');
update preparation_private.tasks set owner_id=md5('worker')::uuid,response='declined';
select test_assert(not exists(select from wa_private.review),'cover requested');
update preparation_private.tasks set response='pending';
update preparation_private.plans set cancelled=true;
select test_assert(not exists(select from wa_private.review),'cancelled');
update preparation_private.plans set cancelled=false;
insert into preparation_private.funding(task_id,requested_by,amount,currency)
 values(md5('task')::uuid,md5('lead')::uuid,1,'CAD');
select test_assert(not exists(select from wa_private.review),'funded duty excluded');
select test_assert((wa_private.muse_summary((now() at time zone 'Africa/Lagos')::date)->>'held_assignments')::int=0,'no funded items in summary');
delete from preparation_private.funding;
select set_config('request.jwt.claim.sub',md5('worker')::uuid::text,true);
set role authenticated;
select public.wa_preference('guest',true,0,auth.uid(),current_setting('fixture.verified')::timestamptz);
select public.wa_preference('duty',false,0,auth.uid(),current_setting('fixture.verified')::timestamptz);
select test_denied('select public.wa_preference(''duty'',true,0,auth.uid(),current_setting(''fixture.verified'')::timestamptz)','stale grant after withdrawal');
reset role;
select test_assert(not exists(select from wa_private.review),'withdrawal hides queued item');
insert into wa_private.visits select md5(n::text)::uuid,(select max(id) from wa_private.decisions where purpose='guest'),now()-n*interval '24 hours'
 from unnest(array[0,1,2,3,7,8]) n;
select test_assert(wa_private.refresh_drafts()=3,'guest day zero, two, seven only');
select test_assert((select array_agg(revision order by revision)=array[0,2,7] from wa_private.review),'exact days');
select test_assert((select total=3 from wa_private.daily_review),'aggregate only');
select test_assert(wa_private.muse_summary((now() at time zone 'Africa/Lagos')::date)=
 jsonb_build_object('version',1,'day',(now() at time zone 'Africa/Lagos')::date,'timezone','Africa/Lagos',
 'guest_drafts',3,'held_assignments',0),'exact summary with no identities or payloads');
select public.wa_preference('guest',true,(select revision from public.wa_preferences() where purpose='guest'),auth.uid(),current_setting('fixture.verified')::timestamptz);
select test_assert(wa_private.refresh_drafts()=0,'repeated consent is idempotent');
update auth.users set phone=repeat('2',11);
select test_assert(not exists(select from wa_private.review),'number changed');
select public.wa_preference('guest',false,0,auth.uid(),current_setting('fixture.verified')::timestamptz);
select public.wa_preference('guest',true,(select revision from public.wa_preferences() where purpose='guest'),auth.uid(),current_setting('fixture.verified')::timestamptz);
select test_assert(wa_private.refresh_drafts()=0,'old visits never replay on new phone');
rollback;
