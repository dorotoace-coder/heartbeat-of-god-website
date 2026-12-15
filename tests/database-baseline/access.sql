-- Inspect effective privileges, including rights inherited through PUBLIC.
begin;
do $$
declare obj record; signature regprocedure;
begin
  if exists (
    select from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where (n.nspname='public' or right(n.nspname,8)='_private')
      and c.relkind in ('r','p') and not c.relrowsecurity
  ) then raise exception 'Application table lacks RLS'; end if;

  for obj in select oid, nspname from pg_namespace where right(nspname,8)='_private' loop
    if has_schema_privilege('anon',obj.oid,'usage,create')
       or has_schema_privilege('authenticated',obj.oid,'create')
       or (obj.nspname='site_care_private' and has_schema_privilege('authenticated',obj.oid,'usage'))
    then raise exception 'Unexpected private schema privileges on %',obj.nspname; end if;
  end loop;

  for obj in
    select c.oid, c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where right(n.nspname,8)='_private' and c.relkind in ('r','p','v','m')
  loop
    if has_any_column_privilege('anon',obj.oid,'select,insert,update,references')
       or has_table_privilege('anon',obj.oid,'delete,truncate,trigger')
       or has_table_privilege('authenticated',obj.oid,'delete,truncate,trigger')
       or has_any_column_privilege('authenticated',obj.oid,'insert,update,references')
       or (obj.oid<>'workspace_private.service_events'::regclass
           and has_any_column_privilege('authenticated',obj.oid,'select'))
    then raise exception 'Unexpected direct private access on %',obj.relname; end if;
  end loop;

  for obj in
    select p.oid,p.proname,p.proconfig,n.oid as ns from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='public' or right(n.nspname,8)='_private') and p.prosecdef
  loop
    if not coalesce(obj.proconfig @> array['search_path=""'],false)
    then raise exception 'Unsafe definer path on %',obj.proname; end if;
    if has_schema_privilege('anon',obj.ns,'usage') and has_function_privilege('anon',obj.oid,'execute')
       and obj.oid not in ('public.mta_registration_composite_exists(text,text)'::regprocedure,
                           'public.public_live_join()'::regprocedure, 'public.public_live_meeting()'::regprocedure,
                           'public.prayer_wall_pray(uuid)'::regprocedure, 'public.hbg_has_staff_role(text[])'::regprocedure)
    then raise exception 'Unexpected anonymous definer on %',obj.proname; end if;
  end loop;

  if not (select relrowsecurity from pg_class where oid='site_care_private.watchdog_delivery'::regclass)
     or exists(select from cron.job where active)
     or exists(select from net.calls)
     or not (select coalesce(reloptions @> array['security_invoker=true'],false)
             from pg_class where oid='public.treasury_monthly_summary'::regclass)
     or has_column_privilege('authenticated','public.profiles','role','update')
     or not has_column_privilege('authenticated','public.profiles','full_name','update')
  then raise exception 'Hosted access or scheduler contract failed'; end if;

  foreach signature in array array[
    'public.treasury_decide_expense(uuid,boolean,text)'::regprocedure,
    'public.treasury_pay_expense(uuid,text,text)'::regprocedure,
    'public.treasury_reverse_income(uuid,text)'::regprocedure,
    'public.treasury_void_expense(uuid,text)'::regprocedure,
    'public.treasury_expense_before_insert()'::regprocedure
  ] loop
    if has_function_privilege('anon', signature, 'execute')
       or has_function_privilege('authenticated', signature, 'execute') <>
          (signature <> 'public.treasury_expense_before_insert()'::regprocedure)
       or not has_function_privilege('service_role', signature, 'execute')
    then raise exception 'Wrong Treasury caller for %',signature; end if;
  end loop;

  if not has_function_privilege('authenticated','public.mta_registration_composite_exists(text,text)','execute')
     or exists (select from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x
                where p.oid='public.mta_registration_composite_exists(text,text)'::regprocedure and x.grantee=0)
  then raise exception 'Registration caller mismatch'; end if;

  if has_function_privilege('anon','public.treasury_has_role_text(text,public.treasury_role[])','execute')
     or has_table_privilege('authenticated','public.sermons','insert,update,truncate')
     or has_column_privilege('authenticated','public.inquiries','message','update')
     or not has_column_privilege('authenticated','public.inquiries','status','update')
     or exists (select from pg_policies where schemaname='public'
                and tablename in ('events','sermons','inquiries','feed_the_future_reports')
                and policyname like 'Authenticated %')
  then raise exception 'Legacy permissions survived'; end if;
end $$;

-- Roll back every synthetic record. No saved tokens, emails or fixed user IDs.
insert into auth.users(id) select md5(role_label)::uuid from
  unnest(array['member','attendance','media','officer','owner']) role_label;
insert into public.profiles(id,role) values (md5('owner')::uuid,'owner');
insert into public.service_attendance_access(user_id,can_submit) values(md5('attendance')::uuid,true);
insert into public.media_vault_staff(user_id) values(md5('media')::uuid);
insert into public.treasury_portal_access(church_id,office,user_id)
  values(md5('org')::uuid,'treasury_leader',md5('officer')::uuid);
insert into public.treasury_members(church_id,user_id,role,active,full_name)
  values(md5('org')::uuid,md5('officer')::uuid,'treasurer',true,'Fixture');
insert into public.events(id,name,event_date,recurrence)
  values(md5('calendar')::uuid,'Replay',date_trunc('day',now())-interval '1 day','weekly');
insert into workspace_private.service_events values(md5('calendar')::uuid);
insert into public.prayer_wall_entries(id,kind,message,approved,share_publicly) values
  (md5('private')::uuid,'prayer','Private test',true,false),
  (md5('shared')::uuid,'prayer','Public test',true,true);

set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub',md5('member')::uuid::text,true);
  if exists(select from public.treasury_members)
     or exists(select from public.treasury_monthly_summary)
     or public.staff_workspace() is not null or exists(select from workspace_private.service_events)
     or public.treasury_has_role(md5('org')::uuid,array['treasurer']::public.treasury_role[]) is not false
  then raise exception 'Ordinary account gained staff rights'; end if;

  perform set_config('request.jwt.claim.sub',md5('attendance')::uuid::text,true);
  if not exists (select from public.attendance_service_choices() where title='Replay')
  then raise exception 'Attendance picker lost its weekly mapping'; end if;

  perform set_config('request.jwt.claim.sub',md5('media')::uuid::text,true);
  if exists(select from workspace_private.service_events)
    or not exists(select from public.shared_service_choices() where title='Replay')
  then raise exception 'Shared service access mismatch'; end if;
  insert into public.sermons(title,preacher,publication_status) values('Replay','Test','draft');
  if not exists(select from public.sermons where title='Replay') then raise exception 'Draft missing'; end if;

  perform set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
  if public.treasury_has_role_text(md5('org')::uuid::text,array['treasurer']::public.treasury_role[]) is not false
    or public.hbg_has_staff_role(array['owner']) is not true
  then raise exception 'Editorial and Treasury rights confused'; end if;
  update public.events set description='Reviewed' where name='Replay';
  if not found then raise exception 'Event editor cannot save'; end if;

  perform set_config('request.jwt.claim.sub',md5('officer')::uuid::text,true);
  if not exists(select from public.treasury_members where user_id=auth.uid())
    or public.treasury_has_role_text(md5('org')::uuid::text,array['treasurer']::public.treasury_role[]) is not true
  then raise exception 'Assigned officer lost access'; end if;
end $$;

set local role anon;
do $$
begin
  if public.mta_registration_composite_exists('','') is not false
     or exists(select from public.sermons where title='Replay')
     or public.prayer_wall_pray(md5('private')::uuid) is not null
     or public.prayer_wall_pray(md5('shared')::uuid) is distinct from 1
  then raise exception 'Public content boundary failed'; end if;
end $$;
rollback;
