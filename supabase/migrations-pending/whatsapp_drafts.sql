-- Review only. No scheduler, external grants, delivery adapter or send state.
begin;

-- GoTrue resolves phone-change codes by pending phone. Require one owner even
-- when two requests race. Existing duplicate pending values must be resolved
-- before applying this migration. Empty values represent no pending change.
create unique index hbg_unique_pending_phone_change on auth.users
 ((ltrim(phone_change, '+'))) where nullif(ltrim(phone_change, '+'), '') is not null;

create schema wa_private;
revoke all on schema wa_private from public, anon, authenticated;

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
 select '+'||regexp_replace(phone,'^\+',''),phone_confirmed_at into number_now,verified
 from auth.users where id=actor for update;
 if not found or actor is distinct from p_actor then raise exception 'Sign in first'; end if;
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
 d.phone='+'||regexp_replace(u.phone,'^\+','') and d.verified_at=u.phone_confirmed_at,false)
 from wa_private.decisions d join auth.users u on u.id=d.person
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
 select d.id,d.person,d.purpose from latest d join auth.users u on u.id=d.person
 where d.granted and d.phone='+'||regexp_replace(u.phone,'^\+','')
 and d.verified_at=u.phone_confirmed_at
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
