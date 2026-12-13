create table public.outreach_workers(user_id uuid primary key references auth.users(id), full_name text);
insert into public.outreach_workers values(md5('worker')::uuid,'Fictional follow-up worker');
create function public.staff_workspace() returns text language sql stable as $$
 select case when auth.uid()=md5('lead')::uuid then 'pastor' when auth.uid()=md5('worker')::uuid then 'evangelism' end
$$;
create table public.congregation_people(id uuid primary key,full_name text not null,phone text);
insert into public.congregation_people values
 (md5('member')::uuid,'Fictional member','000'),
 (md5('visitor')::uuid,'Fictional visitor',null);
create table public.member_profile_intake(person_id uuid references public.congregation_people(id),member_type text,reviewed_at timestamptz);
insert into public.member_profile_intake values(md5('member')::uuid,'member',now()),(md5('visitor')::uuid,'visitor',now());
-- Both rows represent past Sundays; the current Sunday has no service yet if today is Sunday.
insert into public.pulse_services
select md5('sunday-'||n)::uuid,'Sunday Celebration Service',
 today-extract(dow from today)::integer-(case when extract(dow from today)=0 then 7 else 0 end)-n*7,'09:00'
from (select (now() at time zone 'Africa/Lagos')::date today) date cross join generate_series(0,2) n;
