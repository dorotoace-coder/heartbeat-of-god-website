begin;
insert into public.sermons values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Fictional deletion fixture');
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$declare n integer;begin
 delete from public.sermons where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Worker deletion must be denied'; end if;
end$$;
reset role;
-- A legacy pastor role without the workspace gate must also be denied.
update public.profiles set role='pastor' where id='22222222-2222-4222-8222-222222222222';
set local role authenticated;
do $$declare n integer;begin
 delete from public.sermons where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Unassigned role deletion must be denied'; end if;
end$$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare n integer;begin
 delete from public.sermons where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Owner deletion must remove one row'; end if;
end$$;
reset role;
update public.profiles set role='pastor' where id='11111111-1111-4111-8111-111111111111';
insert into public.sermons values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Fictional pastoral deletion');
set local role authenticated;
do $$declare n integer;begin
 delete from public.sermons where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Pastor deletion must remove one row'; end if;
end$$;
reset role;
rollback;
select 'PASS worker and unassigned role denied; owner and pastor confirmed deletion' as result;
