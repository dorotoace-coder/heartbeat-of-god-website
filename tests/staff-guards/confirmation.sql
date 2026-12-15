-- Keep the positive case otherwise eligible, so a missing assertion is the only difference.
insert into public.hm_cases(id,display_name,lane) values(md5('case')::uuid,'fixture','personal');
insert into marriages_private.assignments(case_id,user_id,scope)
 values(md5('case')::uuid,md5('coordinator')::uuid,'counsellor');
insert into marriages_private.invites(id,case_id,token_hash,created_by,claimed_by)
 values(md5('claim')::uuid,md5('case')::uuid,gen_random_uuid()::text,md5('coordinator')::uuid,md5('member')::uuid);
insert into marriages_private.people(id) values(md5('person')::uuid);
insert into marriages_private.case_people(case_id,person_id,linked_by)
 values(md5('case')::uuid,md5('person')::uuid,md5('coordinator')::uuid);
alter table public.member_profile_intake add column user_id uuid;
update public.member_profile_intake set user_id=person_id;
set role authenticated;
do $$
declare target uuid:=md5('case')::uuid; person uuid:=md5('person')::uuid; account uuid:=md5('member')::uuid;
begin
 perform set_config('request.jwt.claim.sub',md5('coordinator')::uuid::text,true);
 for i in 1..3 loop
  begin
   if i=1 then perform public.hm_review_invite(md5('claim')::uuid,true);
   else perform public.hm_review_invite(md5('claim')::uuid,true,case when i=2 then false end);
   end if;
   raise exception 'Missing confirmation accepted';
  exception when raise_exception then
   if sqlerrm <> 'Identity review and valid claim required' then raise; end if;
  end;
 end loop;
 perform public.hm_review_invite(md5('claim')::uuid,true,true);
 perform public.expect_denial(format('select public.hm_person_link_account(%L,%L,%L,null)',target,person,account));
 perform public.expect_denial(format('select public.hm_person_link_account(%L,%L,%L,false)',target,person,account));
 begin
  perform public.hm_person_link_account(target,person,account);
  raise exception 'Omitted confirmation accepted';
 exception when undefined_function then null;
 end;
 perform public.hm_person_link_account(target,person,account,true);
 perform public.expect_denial(format('select public.hm_person_reuse(%L,%L,%L,null)',target,target,person));
 perform public.expect_denial(format('select public.hm_person_reuse(%L,%L,%L,false)',target,target,person));
 begin
  perform public.hm_person_reuse(target,target,person);
  raise exception 'Omitted confirmation accepted';
 exception when undefined_function then null;
 end;
 perform public.expect_denial(format('select public.hm_person_link_member(%L,%L,%L,null)',target,person,account));
 perform public.expect_denial(format('select public.hm_person_link_member(%L,%L,%L,false)',target,person,account));
 begin
  perform public.hm_person_link_member(target,person,account);
  raise exception 'Omitted confirmation accepted';
 exception when undefined_function then null;
 end;
 perform public.hm_person_link_member(target,person,account,true);
 perform public.hm_person_reuse(target,target,person,true);
end $$;
reset role;
