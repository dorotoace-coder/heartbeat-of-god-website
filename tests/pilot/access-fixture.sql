create table public.media_vault_staff(user_id uuid primary key references auth.users);
create table public.foundation_teachers(id uuid primary key references auth.users);
create table public.outreach_workers(user_id uuid primary key references auth.users);
insert into public.treasury_portal_access values('11111111-1111-4111-8111-111111111111','pastor');
update public.profiles set role='owner' where id='11111111-1111-4111-8111-111111111111';
