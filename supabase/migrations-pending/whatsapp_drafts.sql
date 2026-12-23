-- Review only. No scheduler, external grants, delivery adapter or send state.
begin;

create schema wa_private;
revoke all on schema wa_private from public, anon, authenticated;

-- Auth identifies the account. Pulse OS owns the verified contact and challenge.
create table wa_private.verified_phones (
 person uuid primary key references auth.users(id) on delete cascade,
 phone text unique not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
 verified_at timestamptz not null default clock_timestamp()
);
create table wa_private.phone_challenges (
 person uuid primary key references auth.users(id) on delete cascade,
 phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
 started_at timestamptz not null default clock_timestamp(),
 provider_sid text,
 checks smallint not null default 0
);
alter table wa_private.verified_phones enable row level security;
alter table wa_private.phone_challenges enable row level security;

-- The server reserves a challenge before it calls the SMS provider.
create function public.wa_start_phone(p_person uuid,p_phone text)
returns timestamptz language sql security definer set search_path='' as $$
 insert into wa_private.phone_challenges as c(person,phone) values(p_person,p_phone)
 on conflict(person) do update set phone=excluded.phone,started_at=excluded.started_at,
   provider_sid=null,checks=0
 where c.started_at<=clock_timestamp()-interval '1 minute'
 returning started_at
$$;

create function public.wa_bind_phone(p_person uuid,p_started timestamptz,p_sid text)
returns boolean language sql security definer set search_path='' as $$
 with bound as (
  update wa_private.phone_challenges set provider_sid=p_sid
  where person=p_person and started_at=p_started and provider_sid is null and p_sid is not null
  returning 1
 ) select exists(select from bound)
$$;

create function public.wa_check_phone(p_person uuid)
returns table(phone text,started_at timestamptz,provider_sid text)
language sql security definer set search_path='' as $$
 update wa_private.phone_challenges c set checks=c.checks+1
 where c.person=p_person and c.provider_sid is not null and c.checks<5
 and c.started_at>clock_timestamp()-interval '10 minutes'
 returning c.phone,c.started_at,c.provider_sid
$$;

create function public.wa_finish_phone(p_person uuid,p_started timestamptz,p_sid text)
returns boolean language sql security definer set search_path='' as $$
 with verified as (
  delete from wa_private.phone_challenges
  where person=p_person and started_at=p_started and provider_sid=p_sid
  and started_at>clock_timestamp()-interval '10 minutes'
  returning person,phone
 ), saved as (
  insert into wa_private.verified_phones(person,phone) select person,phone from verified
  on conflict(person) do update set phone=excluded.phone,verified_at=excluded.verified_at
  returning 1
 ) select exists(select from saved)
$$;

revoke all on function public.wa_start_phone(uuid,text),public.wa_bind_phone(uuid,timestamptz,text),
 public.wa_check_phone(uuid),public.wa_finish_phone(uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.wa_start_phone(uuid,text),public.wa_bind_phone(uuid,timestamptz,text),
 public.wa_check_phone(uuid),public.wa_finish_phone(uuid,timestamptz,text) to service_role;

create function public.wa_verified_phone()
returns table(last_four text,verified_at timestamptz)
language sql stable security definer set search_path='' as $$
 select right(v.phone,4),v.verified_at from wa_private.verified_phones v where v.person=auth.uid()
$$;
revoke all on function public.wa_verified_phone() from public,anon;
grant execute on function public.wa_verified_phone() to authenticated;

create table wa_private.decisions (
 id bigint generated always as identity primary key,
 person uuid not null references auth.users(id) on delete cascade,
 purpose text not null check (purpose in ('guest','duty')),
 granted boolean not null,
 phone text, verified_at timestamptz,
 decided_at timestamptz not null default clock_timestamp(),
 wording_version integer not null default 1,
 check (not granted or (phone is not null and phone ~ '^\+[1-9][0-9]{7,14}$'
   and verified_at is not null and verified_at <= decided_at))
);
create index wa_latest on wa_private.decisions(person,purpose,id desc);

-- Only the account owner can change consent. A stale grant cannot undo a withdrawal.
create function public.wa_preference(p_purpose text, p_grant boolean, p_revision bigint,p_actor uuid,p_verified_at timestamptz)
returns bigint language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); number_now text; verified timestamptz; revision bigint;
begin
 if actor is null or actor is distinct from p_actor then raise exception 'Sign in first'; end if;
 -- Serialize consent changes for this account, including an unverified opt-out.
 perform pg_advisory_xact_lock(hashtextextended(actor::text, 1));
 select phone,verified_at into number_now,verified
 from wa_private.verified_phones where person=actor for update;
 select max(id) into revision from wa_private.decisions where person=actor and purpose=p_purpose;
 if p_grant and (p_revision is distinct from coalesce(revision,0) or verified is distinct from p_verified_at) then
   raise exception 'Reload preferences before opting in';
 end if;
 if exists(select 1 from wa_private.decisions d where d.id=revision and d.granted=p_grant
   and (not p_grant or (d.phone=number_now and d.verified_at=verified))) then
   return revision;
 end if;
 if p_grant and (number_now is null or verified is null) then raise exception 'Verify phone first'; end if;
 insert into wa_private.decisions(person,purpose,granted,phone,verified_at)
 values(actor,p_purpose,p_grant,case when p_grant then number_now end,case when p_grant then verified end)
 returning id into revision;
 return revision;
end $$;
create function public.wa_preferences() returns table(purpose text,revision bigint,active boolean)
language sql stable security definer set search_path='' as $$
 select distinct on (d.purpose) d.purpose,d.id,coalesce(d.granted and
 d.phone=v.phone and d.verified_at=v.verified_at,false)
 from wa_private.decisions d left join wa_private.verified_phones v on v.person=d.person
 where d.person=auth.uid() order by d.purpose,d.id desc
$$;
revoke all on function public.wa_preference(text,boolean,bigint,uuid,timestamptz),public.wa_preferences() from public,anon;
grant execute on function public.wa_preference(text,boolean,bigint,uuid,timestamptz),public.wa_preferences() to authenticated;

-- Private visit references only. No message bodies or prayer text in the queue.
create table wa_private.visits (
 id uuid primary key, decision_id bigint not null references wa_private.decisions(id) on delete cascade,
 visited_at timestamptz not null, unique(decision_id,visited_at)
);
create table wa_private.drafts (
 decision_id bigint not null references wa_private.decisions(id) on delete cascade,
 source_id uuid not null, kind text not null, revision integer not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key (decision_id,source_id,kind,revision)
);
alter table wa_private.decisions enable row level security;
alter table wa_private.visits enable row level security;
alter table wa_private.drafts enable row level security;

-- Every review rechecks current permission, assignment, funding exclusion and schedule.
create view wa_private.candidates as
with latest as (
 select distinct on (person,purpose) * from wa_private.decisions order by person,purpose,id desc
), eligible as (
 select d.id,d.person,d.purpose from latest d join wa_private.verified_phones v on v.person=d.person
 where d.granted and d.phone=v.phone and d.verified_at=v.verified_at
)
select e.id decision_id,t.id source_id,'assignment'::text kind,t.version revision
 from eligible e join preparation_private.tasks t on e.person=t.owner_id
 join preparation_private.plans p on p.service_id=t.service_id
 join public.pulse_services s on s.id=p.service_id
 where e.purpose='duty' and not t.cancelled and not p.cancelled and t.response='pending'
 and t.status<>'done' and p.service_at>now()
 and p.service_at=((s.service_date+s.service_time) at time zone 'Africa/Lagos')
 and not exists(select 1 from preparation_private.funding f where f.task_id=t.id)
union all
select e.id,v.id,'guest',milestone
 from eligible e join wa_private.visits v on v.decision_id=e.id
 cross join (values(0),(2),(7)) as days(milestone)
 where e.purpose='guest' and floor(extract(epoch from now()-v.visited_at)/86400)=milestone;

create function wa_private.refresh_drafts() returns integer language plpgsql set search_path='' as $$
declare added integer;
begin
 insert into wa_private.drafts(decision_id,source_id,kind,revision)
 select * from wa_private.candidates on conflict do nothing;
 get diagnostics added=row_count;
 return added;
end $$;
revoke all on function wa_private.refresh_drafts() from public,anon,authenticated;
create view wa_private.review as
 select q.*,case when q.kind='assignment' then 'awaiting_template' else 'draft' end as state
 from wa_private.drafts q join wa_private.candidates using(decision_id,source_id,kind,revision);
-- Aggregate counts only. A day without a candidate has no report row.
create view wa_private.daily_review as
 select (created_at at time zone 'Africa/Lagos')::date as review_date,kind,state,count(*) as total
 from wa_private.review group by 1,2,3;
-- Review-only handoff. No privileges for external processes or application roles.
create function wa_private.muse_summary(p_day date) returns jsonb
language sql stable strict security invoker set search_path='' as $$
 select jsonb_build_object(
   'version',1,'day',p_day,'timezone','Africa/Lagos',
   'guest_drafts',coalesce(sum(total) filter(where kind='guest' and state='draft'),0),
   'held_assignments',coalesce(sum(total) filter(where kind='assignment' and state='awaiting_template'),0)
 ) from wa_private.daily_review where review_date=p_day
$$;
revoke all on function wa_private.muse_summary(date) from public,anon,authenticated;
revoke all on all tables in schema wa_private from public,anon,authenticated;
commit;
