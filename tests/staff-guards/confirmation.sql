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
 begin
  perform public.hm_review_invite(md5('claim')::uuid,true,null);
  raise exception 'Missing confirmation accepted';
 exception when raise_exception then
  if sqlerrm <> 'Identity review and valid claim required' then raise; end if;
 end;
 perform public.hm_review_invite(md5('claim')::uuid,true,true);
 perform public.expect_denial(format('select public.hm_person_link_account(%L,%L,%L,null)',target,person,account));
 perform public.hm_person_link_account(target,person,account,true);
 perform public.expect_denial(format('select public.hm_person_reuse(%L,%L,%L,null)',target,target,person));
 perform public.expect_denial(format('select public.hm_person_link_member(%L,%L,%L,null)',target,person,account));
 perform public.hm_person_link_member(target,person,account,true);
end $$;
reset role;
