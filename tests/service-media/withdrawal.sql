begin;
-- Legacy duplicate links must not prevent withdrawal. Only synthetic rows.
alter table public.sermons disable trigger sermon_video_check;
insert into public.sermons(id,title,preacher,youtube_url,publication_status) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Withdraw fixture','','https://youtu.be/abcdefghijk','published'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Legacy duplicate','','https://youtu.be/abcdefghijk','published');
alter table public.sermons enable trigger sermon_video_check;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
update public.sermons set publication_status='draft' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select public.test_assert((select publication_status='draft' and youtube_url='https://youtu.be/abcdefghijk' from public.sermons where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'Withdrawal preserves original video URL');
set local role anon;
select public.test_assert((select count(*)=0 from public.sermons where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'Withdrawn video is no longer public');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
update public.sermons set youtube_url='https://youtu.be/lmnopqrstuv',publication_status='published' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role anon;
select public.test_assert((select count(*)=1 from public.sermons where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'Edited recording can be republished');
reset role;
rollback;
