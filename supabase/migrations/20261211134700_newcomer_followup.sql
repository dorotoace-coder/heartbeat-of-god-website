-- Newcomer follow-up, step 1: a three-checkpoint plan for first-time visitors and
-- new converts entered by workers through People Intake.
--   Welcome message within 24 hours, phone call within 36 hours, visit or video
--   call within 7 days (end of that ministry day, Africa/Lagos).
-- Additive only: new tables, new functions and one extra help topic. Existing
-- people, follow-up, permission and outreach records are not changed.
-- After the three checkpoints the plan stays open as "Next step": the follow-up person
-- keeps one dated next step at a time until one is done with none after it, or the
-- Follow-Up Lead closes the plan as "Handed on" (for example to Foundation School).
-- No message, call or reminder is sent by anything in this file.
-- The Follow-Up Lead is a role held as data; no account is named here.
begin;

create schema if not exists newcomer_private;
revoke all on schema newcomer_private from public, anon;
grant usage on schema newcomer_private to authenticated;

-- ── Follow-Up Lead role ────────────────────────────────────────────────
-- A lead is a member of the follow-up team (outreach_workers) chosen by the Pastor.
create table public.followup_leads (
 user_id uuid primary key references public.outreach_workers(user_id),
 active boolean not null default true,
 assigned_by uuid not null references auth.users(id),
 updated_at timestamptz not null default now()
);

-- ── Plans, checkpoints, linked registrations, history ──────────────────
create table public.newcomer_followups (
 id uuid primary key,
 person_id uuid not null unique references public.congregation_people(id),
 kind text not null check (kind in ('first_timer','new_convert')),
 contact_permission boolean not null,
 -- Matching keys for duplicate registrations: last ten phone digits, and a tidy name.
 phone_key text check (phone_key is null or phone_key ~ '^[0-9]{7,10}$'),
 name_key text not null check (length(name_key) between 1 and 160),
 first_visit date,
 registered_at timestamptz not null default now(),
 owner_id uuid references public.outreach_workers(user_id),
 status text not null check (status in ('no_permission','open','next_step','completed','no_response','handed_on')),
 review_state text check (review_state in ('awaiting','kept_closed')),
 handoff_reason text check (handoff_reason in ('foundation_school','department','settled_member','not_continuing')),
 -- The one open next step. Earlier, replaced and done next steps stay in the history.
 next_action text check (next_action in ('call_again','visit','invite_service','invite_foundation_school','invite_department','other')),
 next_detail text check (next_detail is null or length(next_detail) between 1 and 140),
 next_due_at timestamptz,
 next_set_by uuid references auth.users(id),
 next_set_at timestamptz,
 closed_at timestamptz,
 created_by uuid not null references auth.users(id),
 version integer not null default 1 check (version > 0),
 check ((status = 'no_permission') = (not contact_permission)),
 check ((status in ('completed','no_response','handed_on')) = (closed_at is not null)),
 check ((status = 'no_response') = (review_state is not null)),
 check ((status = 'handed_on') = (handoff_reason is not null)),
 check ((next_action is null) = (next_due_at is null) and (next_action is null) = (next_set_by is null)
   and (next_action is null) = (next_set_at is null)),
 check (next_detail is null or next_action is not null),
 check (next_action is null or status in ('open','next_step'))
);
create index newcomer_followups_owner on public.newcomer_followups(owner_id, status);
create index newcomer_followups_phone on public.newcomer_followups(phone_key) where phone_key is not null;
create index newcomer_followups_name on public.newcomer_followups(name_key, first_visit);

create table public.newcomer_checkpoints (
 followup_id uuid not null references public.newcomer_followups(id),
 step text not null check (step in ('welcome','call','visit')),
 due_at timestamptz not null,
 completed_at timestamptz,
 completed_by uuid references auth.users(id),
 primary key (followup_id, step),
 check ((completed_at is null) = (completed_by is null))
);

-- A second intake of someone already on a plan points at that plan instead of starting another.
create table public.newcomer_registrations (
 person_id uuid primary key references public.congregation_people(id),
 followup_id uuid not null references public.newcomer_followups(id),
 reason text not null check (reason in ('same_phone','same_name_first_visit')),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now()
);
create index newcomer_registrations_plan on public.newcomer_registrations(followup_id);

-- Append-only history. An attempt is one-way (no answer, message sent, voicemail);
-- a contact is two-way (call answered, reply received, visit or video call made).
create table public.newcomer_followup_events (
 id uuid primary key,
 followup_id uuid not null references public.newcomer_followups(id),
 entry text not null check (entry in ('created','attempt','contact','assigned','duplicate_linked',
   'permission_recorded','closed_no_response','reopened','kept_closed',
   'next_step_set','next_step_replaced','next_step_done','handed_on')),
 step text check (step in ('welcome','call','visit')),
 outcome text check (outcome in ('no_answer','message_sent','left_voicemail',
   'call_answered','reply_received','visit_made','video_call')),
 note text check (note is null or length(trim(note)) between 1 and 500),
 owner_id uuid references public.outreach_workers(user_id),
 linked_person uuid references public.congregation_people(id),
 next_action text check (next_action in ('call_again','visit','invite_service','invite_foundation_school','invite_department','other')),
 next_due_at timestamptz,
 handoff_reason text check (handoff_reason in ('foundation_school','department','settled_member','not_continuing')),
 actor_id uuid not null references auth.users(id),
 occurred_at timestamptz not null default now(),
 check ((entry in ('attempt','contact')) = (step is not null and outcome is not null)),
 check (entry <> 'attempt' or outcome in ('no_answer','message_sent','left_voicemail')),
 check (entry <> 'contact' or outcome in ('call_answered','reply_received','visit_made','video_call')),
 check ((entry = 'assigned') = (owner_id is not null)),
 check ((entry = 'duplicate_linked') = (linked_person is not null)),
 check ((entry in ('next_step_set','next_step_replaced','next_step_done')) = (next_action is not null)),
 check ((next_action is null) = (next_due_at is null)),
 check (entry <> 'next_step_done' or note is not null),
 check ((entry = 'handed_on') = (handoff_reason is not null))
);
create index newcomer_events_plan_time on public.newcomer_followup_events(followup_id, occurred_at desc);

create function newcomer_private.keep_history() returns trigger
language plpgsql set search_path='' as $$
begin
 raise exception 'Follow-up history is kept as recorded.' using errcode='HB050';
end $$;
create trigger newcomer_events_append_only before update or delete on public.newcomer_followup_events
 for each row execute function newcomer_private.keep_history();
create trigger newcomer_registrations_append_only before update or delete on public.newcomer_registrations
 for each row execute function newcomer_private.keep_history();

-- ── Who may see what ───────────────────────────────────────────────────
create function newcomer_private.is_pastoral() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.staff_workspace() = 'pastor'
$$;
create function newcomer_private.is_lead() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (newcomer_private.is_pastoral()
  or exists(select 1 from public.followup_leads where user_id = auth.uid() and active))
$$;
create function newcomer_private.can_read(p_followup uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (newcomer_private.is_lead()
  or exists(select 1 from public.newcomer_followups where id = p_followup and owner_id = auth.uid()))
$$;
revoke all on function newcomer_private.is_pastoral(), newcomer_private.is_lead(), newcomer_private.can_read(uuid) from public, anon;
grant execute on function newcomer_private.is_pastoral(), newcomer_private.is_lead(), newcomer_private.can_read(uuid) to authenticated;
revoke all on function newcomer_private.keep_history() from public, anon, authenticated;

alter table public.followup_leads enable row level security;
alter table public.newcomer_followups enable row level security;
alter table public.newcomer_checkpoints enable row level security;
alter table public.newcomer_registrations enable row level security;
alter table public.newcomer_followup_events enable row level security;
revoke all on public.followup_leads, public.newcomer_followups, public.newcomer_checkpoints,
 public.newcomer_registrations, public.newcomer_followup_events from public, anon, authenticated;
grant select on public.followup_leads, public.newcomer_followups, public.newcomer_checkpoints,
 public.newcomer_registrations, public.newcomer_followup_events to authenticated;
create policy followup_leads_read on public.followup_leads for select to authenticated
 using (newcomer_private.is_pastoral() or user_id = (select auth.uid()));
create policy newcomer_followups_read on public.newcomer_followups for select to authenticated
 using (newcomer_private.can_read(id));
create policy newcomer_checkpoints_read on public.newcomer_checkpoints for select to authenticated
 using (newcomer_private.can_read(followup_id));
create policy newcomer_registrations_read on public.newcomer_registrations for select to authenticated
 using (newcomer_private.is_lead());
create policy newcomer_events_read on public.newcomer_followup_events for select to authenticated
 using (newcomer_private.can_read(followup_id));

-- ── Pure helpers (mirrored in src/lib/followup/newcomer.ts) ────────────
create function newcomer_private.phone_key(p_phone text) returns text
language sql immutable set search_path='' as $$
 select case when length(d) >= 7 then right(d, 10) end
 from (select regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g') as d) digits
$$;
create function newcomer_private.name_key(p_name text) returns text
language sql immutable set search_path='' as $$
 select lower(regexp_replace(trim(coalesce(p_name,'')), '\s+', ' ', 'g'))
$$;
-- Welcome +24h and call +36h from registration; visit by 23:59 Lagos time seven days later.
create function newcomer_private.due_dates(p_from timestamptz)
returns table(step text, due_at timestamptz)
language sql stable set search_path='' as $$
 select 'welcome', p_from + interval '24 hours'
 union all select 'call', p_from + interval '36 hours'
 union all select 'visit', ((((p_from at time zone 'Africa/Lagos')::date + 7) + time '23:59') at time zone 'Africa/Lagos')
$$;
-- Call attempts since the plan last opened (creation or a Lead's reopen).
create function newcomer_private.call_attempts(p_followup uuid)
returns table(attempts integer, first_attempt timestamptz)
language sql stable security definer set search_path='' as $$
 select count(*)::int, min(e.occurred_at)
 from public.newcomer_followup_events e
 where e.followup_id = p_followup and e.entry = 'attempt' and e.step = 'call'
  and e.occurred_at >= coalesce((select max(r.occurred_at) from public.newcomer_followup_events r
   where r.followup_id = p_followup and r.entry in ('reopened','permission_recorded')), '-infinity'::timestamptz)
$$;
revoke all on function newcomer_private.phone_key(text), newcomer_private.name_key(text),
 newcomer_private.due_dates(timestamptz), newcomer_private.call_attempts(uuid) from public, anon;
grant execute on function newcomer_private.phone_key(text), newcomer_private.name_key(text),
 newcomer_private.due_dates(timestamptz) to authenticated;

create function newcomer_private.open_checkpoints(p_followup uuid, p_from timestamptz) returns void
language sql security definer set search_path='' as $$
 insert into public.newcomer_checkpoints(followup_id, step, due_at)
 select p_followup, d.step, d.due_at from newcomer_private.due_dates(p_from) d
 on conflict (followup_id, step) do update set due_at = excluded.due_at
  where public.newcomer_checkpoints.completed_at is null
$$;
revoke all on function newcomer_private.open_checkpoints(uuid, timestamptz) from public, anon, authenticated;

-- ── Next step: one open at a time, due at 23:59 Lagos time on its date ──
create function newcomer_private.next_step_due(p_date date) returns timestamptz
language sql stable set search_path='' as $$
 select (p_date + time '23:59') at time zone 'Africa/Lagos'
$$;
revoke all on function newcomer_private.next_step_due(date) from public, anon;
grant execute on function newcomer_private.next_step_due(date) to authenticated;

-- Sets (or replaces) the open next step. The caller has checked access and holds the plan row lock.
create function newcomer_private.set_next_step(p_followup uuid, p_request uuid, p_action text, p_detail text, p_due date) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_detail text := nullif(trim(p_detail),'');
 today date := (now() at time zone 'Africa/Lagos')::date;
begin
 if p_action is null or p_action not in ('call_again','visit','invite_service','invite_foundation_school','invite_department','other')
    or p_due is null or p_due < today or p_due > today + 90 or length(coalesce(clean_detail,'')) > 140
    or (p_action = 'other' and clean_detail is null) then
  raise exception 'Choose a next step and a due date from today up to 90 days ahead' using errcode='HB058';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup;
 if plan.status not in ('open','next_step') then raise exception 'Follow-up is closed' using errcode='HB054'; end if;
 -- The step being replaced is written to the history before the new one.
 if plan.next_action is not null then
  insert into public.newcomer_followup_events(id, followup_id, entry, next_action, next_due_at, note, actor_id, occurred_at)
  values (gen_random_uuid(), p_followup, 'next_step_replaced', plan.next_action, plan.next_due_at, plan.next_detail, auth.uid(), clock_timestamp());
 end if;
 update public.newcomer_followups set next_action = p_action, next_detail = clean_detail,
  next_due_at = newcomer_private.next_step_due(p_due), next_set_by = auth.uid(), next_set_at = now(), version = version + 1
 where id = p_followup;
 insert into public.newcomer_followup_events(id, followup_id, entry, next_action, next_due_at, note, actor_id, occurred_at)
 values (coalesce(p_request, gen_random_uuid()), p_followup, 'next_step_set', p_action,
  newcomer_private.next_step_due(p_due), clean_detail, auth.uid(), clock_timestamp());
end $$;
revoke all on function newcomer_private.set_next_step(uuid, uuid, text, text, date) from public, anon, authenticated;

-- What a worker is told after intake. Operational only: no owner, notes or history.
create function newcomer_private.intake_result(p_person uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'person_id', p_person,
  'outcome', case when r.person_id is not null then 'duplicate'
   when f.status = 'no_permission' then 'no_permission' else 'created' end,
  'status', coalesce(f.status, linked.status),
  'registered_on', ((coalesce(linked.registered_at, f.registered_at)) at time zone 'Africa/Lagos')::date)
 from (select p_person as id) x
 left join public.newcomer_followups f on f.person_id = x.id
 left join public.newcomer_registrations r on r.person_id = x.id
 left join public.newcomer_followups linked on linked.id = r.followup_id
$$;
revoke all on function newcomer_private.intake_result(uuid) from public, anon, authenticated;

-- ── Intake: save the person and start (or link) the plan in one step ───
create function public.newcomer_intake(
 p_id uuid, p_name text, p_phone text, p_address text, p_social text,
 p_first_visit date, p_school boolean, p_kind text, p_permission boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare workspace text := public.staff_workspace(); person public.congregation_people;
 clean_name text := trim(coalesce(p_name,'')); clean_phone text := nullif(trim(p_phone),'');
 clean_address text := nullif(trim(p_address),''); clean_social text := nullif(trim(p_social),'');
 key_phone text := newcomer_private.phone_key(p_phone); key_name text := newcomer_private.name_key(p_name);
 existing public.newcomer_followups;
begin
 if auth.uid() is null or coalesce(workspace,'') not in ('pastor','attendance') then
  raise exception 'People intake access required' using errcode='42501';
 end if;
 -- Retry only the exact earlier save from the same worker.
 select * into person from public.congregation_people where id = p_id;
 if found then
  if person.created_by = auth.uid() and person.full_name = clean_name and person.phone is not distinct from clean_phone
     and person.address is not distinct from clean_address and person.social_contact is not distinct from clean_social
     and person.first_visit is not distinct from p_first_visit and person.requests_school = coalesce(p_school,false)
     and (exists(select 1 from public.newcomer_followups where person_id = p_id and kind = p_kind)
       or exists(select 1 from public.newcomer_registrations where person_id = p_id)) then
   return newcomer_private.intake_result(p_id);
  end if;
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 if p_id is null or length(clean_name) not between 1 and 160 or length(coalesce(clean_phone,'')) > 80
    or p_kind is null or p_kind not in ('first_timer','new_convert') or p_permission is null
    or (p_first_visit is not null and p_first_visit > (now() at time zone 'Africa/Lagos')::date) then
  raise exception 'Check the name, newcomer type and first visit date' using errcode='HB051';
 end if;
 -- One intake at a time decides whether a plan already exists.
 perform pg_advisory_xact_lock(hashtext('newcomer-intake'));
 insert into public.congregation_people(id, full_name, phone, address, social_contact, first_visit, requests_school, created_by)
 values (p_id, clean_name, clean_phone, clean_address, clean_social, p_first_visit, coalesce(p_school,false), auth.uid());

 select * into existing from public.newcomer_followups f
 where (key_phone is not null and f.phone_key = key_phone)
    or (p_first_visit is not null and f.first_visit = p_first_visit and f.name_key = key_name)
 order by f.registered_at, f.id limit 1 for update;
 if found then
  insert into public.newcomer_registrations(person_id, followup_id, reason, recorded_by)
  values (p_id, existing.id, case when key_phone is not null and existing.phone_key = key_phone
   then 'same_phone' else 'same_name_first_visit' end, auth.uid());
  insert into public.newcomer_followup_events(id, followup_id, entry, linked_person, actor_id)
  values (gen_random_uuid(), existing.id, 'duplicate_linked', p_id, auth.uid());
  -- Permission given at the second intake opens the earlier plan; it never starts a second one.
  if existing.status = 'no_permission' and p_permission then
   update public.newcomer_followups set contact_permission = true, status = 'open', version = version + 1 where id = existing.id;
   perform newcomer_private.open_checkpoints(existing.id, now());
   insert into public.newcomer_followup_events(id, followup_id, entry, actor_id)
   values (gen_random_uuid(), existing.id, 'permission_recorded', auth.uid());
  end if;
  return newcomer_private.intake_result(p_id);
 end if;

 insert into public.newcomer_followups(id, person_id, kind, contact_permission, phone_key, name_key, first_visit, status, created_by)
 values (p_id, p_id, p_kind, p_permission, key_phone, key_name, p_first_visit,
  case when p_permission then 'open' else 'no_permission' end, auth.uid());
 if p_permission then perform newcomer_private.open_checkpoints(p_id, now()); end if;
 insert into public.newcomer_followup_events(id, followup_id, entry, actor_id)
 values (gen_random_uuid(), p_id, 'created', auth.uid());
 return newcomer_private.intake_result(p_id);
end $$;

-- ── Follow-Up Lead role (Pastor only) ──────────────────────────────────
create function public.followup_lead_set(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not newcomer_private.is_pastoral() then raise exception 'Pastor access required' using errcode='42501'; end if;
 if p_user is null or p_active is null or not exists(select 1 from public.outreach_workers where user_id = p_user) then
  raise exception 'Choose a follow-up team member' using errcode='HB055';
 end if;
 insert into public.followup_leads(user_id, active, assigned_by) values (p_user, p_active, auth.uid())
 on conflict (user_id) do update set active = excluded.active, assigned_by = excluded.assigned_by, updated_at = now();
end $$;

-- ── Assign the one named follow-up person ──────────────────────────────
create function public.newcomer_assign(p_request uuid, p_followup uuid, p_owner uuid, p_version integer) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups;
begin
 if not newcomer_private.is_lead() then raise exception 'Follow-Up Lead access required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and entry = 'assigned' and owner_id = p_owner and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup for update;
 if not found or plan.status = 'no_permission' then raise exception 'Follow-up unavailable' using errcode='42501'; end if;
 if plan.version is distinct from p_version then raise exception 'This follow-up changed. Refresh and try again.' using errcode='HB052'; end if;
 if plan.status not in ('open','next_step') then raise exception 'Follow-up is closed' using errcode='HB054'; end if;
 if p_owner is null or not exists(select 1 from public.outreach_workers where user_id = p_owner) then
  raise exception 'Choose a follow-up team member' using errcode='HB055';
 end if;
 if plan.owner_id is not distinct from p_owner then return; end if;
 update public.newcomer_followups set owner_id = p_owner, version = version + 1 where id = p_followup;
 insert into public.newcomer_followup_events(id, followup_id, entry, owner_id, actor_id)
 values (p_request, p_followup, 'assigned', p_owner, auth.uid());
end $$;

-- ── Record an attempt or a contact on one checkpoint ───────────────────
-- Optionally sets the next step in the same save.
create function public.newcomer_record(p_request uuid, p_followup uuid, p_step text, p_outcome text, p_note text,
 p_next_action text default null, p_next_detail text default null, p_next_due date default null) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),''); kind text; cp public.newcomer_checkpoints;
 steps text[] := array['welcome','call','visit'];
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and step = p_step and outcome = p_outcome and note is not distinct from clean_note and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup for update;
 if not found or not (newcomer_private.is_lead() or coalesce(plan.owner_id = auth.uid(), false)) then
  raise exception 'Follow-up unavailable' using errcode='42501';
 end if;
 if plan.status <> 'open' then raise exception 'Follow-up is closed' using errcode='HB054'; end if;
 kind := case when p_outcome in ('no_answer','message_sent','left_voicemail') then 'attempt'
  when p_outcome in ('call_answered','reply_received','visit_made','video_call') then 'contact' end;
 if kind is null or p_step is null or not p_step = any(steps) or length(coalesce(clean_note,'')) > 500
    or (kind = 'contact' and p_step = 'call' and p_outcome not in ('call_answered','video_call','visit_made'))
    or (kind = 'contact' and p_step = 'visit' and p_outcome not in ('visit_made','video_call')) then
  raise exception 'Choose what happened for this checkpoint' using errcode='HB051';
 end if;
 select * into cp from public.newcomer_checkpoints where followup_id = p_followup and step = p_step;
 if not found then raise exception 'Follow-up unavailable' using errcode='42501'; end if;
 if cp.completed_at is not null then raise exception 'This checkpoint is already complete' using errcode='HB053'; end if;
 insert into public.newcomer_followup_events(id, followup_id, entry, step, outcome, note, actor_id)
 values (p_request, p_followup, kind, p_step, p_outcome, clean_note, auth.uid());
 if kind = 'contact' then
  -- Two-way contact completes this checkpoint and any earlier one still open.
  update public.newcomer_checkpoints set completed_at = now(), completed_by = auth.uid()
  where followup_id = p_followup and completed_at is null
   and array_position(steps, step) <= array_position(steps, p_step);
  -- All three done: the plan stays open as "Next step" until a next step is done with none after it,
  -- or the Lead hands it on.
  if not exists(select 1 from public.newcomer_checkpoints where followup_id = p_followup and completed_at is null) then
   update public.newcomer_followups set status = 'next_step', version = version + 1 where id = p_followup;
  else
   update public.newcomer_followups set version = version + 1 where id = p_followup;
  end if;
 end if;
 if p_next_action is not null then
  perform newcomer_private.set_next_step(p_followup, null, p_next_action, p_next_detail, p_next_due);
 elsif p_next_due is not null or nullif(trim(p_next_detail),'') is not null then
  raise exception 'Choose a next step and a due date from today up to 90 days ahead' using errcode='HB058';
 end if;
end $$;

-- ── Next step: set or replace, standalone ──────────────────────────────
create function public.newcomer_set_next_step(p_request uuid, p_followup uuid, p_action text, p_detail text, p_due date) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and entry = 'next_step_set' and next_action = p_action and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup for update;
 if not found or not (newcomer_private.is_lead() or coalesce(plan.owner_id = auth.uid(), false)) then
  raise exception 'Follow-up unavailable' using errcode='42501';
 end if;
 if plan.status not in ('open','next_step') then raise exception 'Follow-up is closed' using errcode='HB054'; end if;
 perform newcomer_private.set_next_step(p_followup, p_request, p_action, p_detail, p_due);
end $$;

-- ── Next step: mark done with what happened, optionally setting the one after it ──
create function public.newcomer_next_step_done(p_request uuid, p_followup uuid, p_note text,
 p_next_action text default null, p_next_detail text default null, p_next_due date default null) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),'');
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and entry = 'next_step_done' and note is not distinct from clean_note and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup for update;
 if not found or not (newcomer_private.is_lead() or coalesce(plan.owner_id = auth.uid(), false)) then
  raise exception 'Follow-up unavailable' using errcode='42501';
 end if;
 if plan.status not in ('open','next_step') then raise exception 'Follow-up is closed' using errcode='HB054'; end if;
 if plan.next_action is null then raise exception 'There is no open next step' using errcode='HB057'; end if;
 if clean_note is null or length(clean_note) > 500 then
  raise exception 'Write what happened (up to 500 characters)' using errcode='HB051';
 end if;
 insert into public.newcomer_followup_events(id, followup_id, entry, next_action, next_due_at, note, actor_id, occurred_at)
 values (p_request, p_followup, 'next_step_done', plan.next_action, plan.next_due_at, clean_note, auth.uid(), clock_timestamp());
 update public.newcomer_followups set next_action = null, next_detail = null, next_due_at = null, next_set_by = null,
  next_set_at = null, version = version + 1 where id = p_followup;
 if p_next_action is not null then
  perform newcomer_private.set_next_step(p_followup, null, p_next_action, p_next_detail, p_next_due);
 elsif p_next_due is not null or nullif(trim(p_next_detail),'') is not null then
  raise exception 'Choose a next step and a due date from today up to 90 days ahead' using errcode='HB058';
 elsif plan.status = 'next_step' then
  -- Done with nothing after it, once the three checkpoints are complete: the follow-up is complete.
  update public.newcomer_followups set status = 'completed', closed_at = now() where id = p_followup;
 end if;
end $$;

-- ── Lead or Pastor: close as Handed on after the three checkpoints ─────
create function public.newcomer_hand_on(p_request uuid, p_followup uuid, p_reason text, p_note text, p_version integer) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),'');
begin
 if not newcomer_private.is_lead() then raise exception 'Follow-Up Lead access required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and entry = 'handed_on' and handoff_reason = p_reason and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 if p_reason is null or p_reason not in ('foundation_school','department','settled_member','not_continuing')
    or length(coalesce(clean_note,'')) > 500 then
  raise exception 'Choose where they were handed on' using errcode='HB051';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup for update;
 if not found then raise exception 'Follow-up unavailable' using errcode='42501'; end if;
 if plan.version is distinct from p_version then raise exception 'This follow-up changed. Refresh and try again.' using errcode='HB052'; end if;
 if plan.status <> 'next_step' then
  raise exception 'A follow-up can be handed on once its three checkpoints are complete' using errcode='HB059';
 end if;
 update public.newcomer_followups set status = 'handed_on', handoff_reason = p_reason, closed_at = now(),
  next_action = null, next_detail = null, next_due_at = null, next_set_by = null, next_set_at = null, version = version + 1
 where id = p_followup;
 insert into public.newcomer_followup_events(id, followup_id, entry, handoff_reason, note, actor_id, occurred_at)
 values (p_request, p_followup, 'handed_on', p_reason, clean_note, auth.uid(), clock_timestamp());
end $$;

-- ── No response: three call attempts over about 72 hours, no contact ───
create function public.newcomer_close_no_response(p_request uuid, p_followup uuid, p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),''); tries record;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and entry = 'closed_no_response' and note is not distinct from clean_note and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup for update;
 if not found or not (newcomer_private.is_lead() or coalesce(plan.owner_id = auth.uid(), false)) then
  raise exception 'Follow-up unavailable' using errcode='42501';
 end if;
 if plan.status <> 'open' then raise exception 'Follow-up is closed' using errcode='HB054'; end if;
 if length(coalesce(clean_note,'')) > 500 then raise exception 'Keep the note under 500 characters' using errcode='HB051'; end if;
 select * into tries from newcomer_private.call_attempts(p_followup);
 if exists(select 1 from public.newcomer_checkpoints where followup_id = p_followup and step = 'call' and completed_at is not null)
    or tries.attempts < 3 or tries.first_attempt > now() - interval '72 hours' then
  raise exception 'No response can be recorded after three call attempts over about 72 hours' using errcode='HB056';
 end if;
 update public.newcomer_followups set status = 'no_response', review_state = 'awaiting', closed_at = now(),
  next_action = null, next_detail = null, next_due_at = null, next_set_by = null, next_set_at = null, version = version + 1
 where id = p_followup;
 insert into public.newcomer_followup_events(id, followup_id, entry, note, actor_id)
 values (p_request, p_followup, 'closed_no_response', clean_note, auth.uid());
end $$;

-- ── Lead review of a "No response" closure ─────────────────────────────
create function public.newcomer_review(p_request uuid, p_followup uuid, p_decision text, p_note text, p_version integer) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),'');
 entry_name text := case p_decision when 'reopen' then 'reopened' when 'keep_closed' then 'kept_closed' end;
begin
 if not newcomer_private.is_lead() then raise exception 'Follow-Up Lead access required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and entry = entry_name and note is not distinct from clean_note and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 if entry_name is null or length(coalesce(clean_note,'')) > 500 then
  raise exception 'Choose reopen or keep closed' using errcode='HB051';
 end if;
 select * into plan from public.newcomer_followups where id = p_followup for update;
 if not found then raise exception 'Follow-up unavailable' using errcode='42501'; end if;
 if plan.version is distinct from p_version then raise exception 'This follow-up changed. Refresh and try again.' using errcode='HB052'; end if;
 if plan.status <> 'no_response' or (p_decision = 'keep_closed' and plan.review_state <> 'awaiting') then
  raise exception 'Only a No response closure can be reviewed' using errcode='HB054';
 end if;
 if p_decision = 'reopen' then
  update public.newcomer_followups set status = 'open', review_state = null, closed_at = null, version = version + 1 where id = p_followup;
  -- Open checkpoints get fresh due dates from the reopen; completed ones stay complete.
  perform newcomer_private.open_checkpoints(p_followup, now());
 else
  update public.newcomer_followups set review_state = 'kept_closed', version = version + 1 where id = p_followup;
 end if;
 insert into public.newcomer_followup_events(id, followup_id, entry, note, actor_id)
 values (p_request, p_followup, entry_name, clean_note, auth.uid());
end $$;

-- ── Reads ──────────────────────────────────────────────────────────────
-- Board rows: every plan for the Lead and pastoral roles, otherwise only plans you own.
create function public.newcomer_followup_board()
returns table(id uuid, full_name text, phone text, kind text, status text, review_state text, owner_id uuid,
 registered_at timestamptz, closed_at timestamptz, version integer, checkpoints jsonb,
 call_attempts integer, first_call_attempt timestamptz, linked_registrations integer,
 next_action text, next_detail text, next_due_at timestamptz, next_set_at timestamptz, handoff_reason text)
language sql stable security definer set search_path='' as $$
 select f.id, p.full_name, p.phone, f.kind, f.status, f.review_state, f.owner_id, f.registered_at, f.closed_at, f.version,
  coalesce((select jsonb_agg(jsonb_build_object('step', c.step, 'due_at', c.due_at, 'completed_at', c.completed_at,
    'attempts', (select count(*) from public.newcomer_followup_events e where e.followup_id = f.id and e.step = c.step and e.entry = 'attempt'))
    order by array_position(array['welcome','call','visit'], c.step))
   from public.newcomer_checkpoints c where c.followup_id = f.id), '[]'::jsonb),
  tries.attempts, tries.first_attempt,
  (select count(*)::int from public.newcomer_registrations r where r.followup_id = f.id),
  f.next_action, f.next_detail, f.next_due_at, f.next_set_at, f.handoff_reason
 from public.newcomer_followups f
 join public.congregation_people p on p.id = f.person_id
 cross join lateral newcomer_private.call_attempts(f.id) tries
 where auth.uid() is not null and f.status <> 'no_permission'
  and (newcomer_private.is_lead() or f.owner_id = auth.uid())
  and (f.status in ('open','next_step','no_response') or f.closed_at > now() - interval '30 days')
 order by f.registered_at desc, f.id
 limit 500
$$;

-- Lead and Pastor attention list: names only for these roles.
create function public.newcomer_attention()
returns table(followup_id uuid, full_name text, reason text, due_at timestamptz, owner_id uuid)
language plpgsql stable security definer set search_path='' as $$
begin
 if not newcomer_private.is_lead() then raise exception 'Follow-Up Lead access required' using errcode='42501'; end if;
 return query
 select f.id, p.full_name, 'overdue_' || c.step, c.due_at, f.owner_id
 from public.newcomer_followups f join public.congregation_people p on p.id = f.person_id
 join public.newcomer_checkpoints c on c.followup_id = f.id
 where f.status = 'open' and c.completed_at is null and c.due_at < now()
 union all
 select f.id, p.full_name, 'overdue_next_step', f.next_due_at, f.owner_id
 from public.newcomer_followups f join public.congregation_people p on p.id = f.person_id
 where f.status in ('open','next_step') and f.next_due_at < now()
 union all
 select f.id, p.full_name, 'no_response_review', f.closed_at, f.owner_id
 from public.newcomer_followups f join public.congregation_people p on p.id = f.person_id
 where f.status = 'no_response' and f.review_state = 'awaiting'
 order by 4, 2
 limit 200;
end $$;

-- Operational counts for heads of department and intake staff: numbers only.
create function public.newcomer_followup_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not (newcomer_private.is_lead() or coalesce(public.staff_workspace(),'') in ('attendance','evangelism')) then
  raise exception 'Staff access required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'open', (select count(*) from public.newcomer_followups where status in ('open','next_step')),
  'overdue', (select count(*) from public.newcomer_followups f where f.status in ('open','next_step') and (f.next_due_at < now()
    or exists(select 1 from public.newcomer_checkpoints c where c.followup_id = f.id and c.completed_at is null and c.due_at < now()))),
  'unassigned', (select count(*) from public.newcomer_followups where status in ('open','next_step') and owner_id is null),
  'awaiting_review', (select count(*) from public.newcomer_followups where status = 'no_response' and review_state = 'awaiting'),
  'no_permission', (select count(*) from public.newcomer_followups where status = 'no_permission'));
end $$;

-- Which newcomer controls this account may see.
create function public.newcomer_access() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('lead', newcomer_private.is_lead(), 'pastoral', newcomer_private.is_pastoral())
$$;

revoke all on function public.newcomer_intake(uuid,text,text,text,text,date,boolean,text,boolean),
 public.followup_lead_set(uuid,boolean), public.newcomer_assign(uuid,uuid,uuid,integer),
 public.newcomer_record(uuid,uuid,text,text,text,text,text,date), public.newcomer_set_next_step(uuid,uuid,text,text,date),
 public.newcomer_next_step_done(uuid,uuid,text,text,text,date), public.newcomer_hand_on(uuid,uuid,text,text,integer),
 public.newcomer_close_no_response(uuid,uuid,text),
 public.newcomer_review(uuid,uuid,text,text,integer), public.newcomer_followup_board(),
 public.newcomer_attention(), public.newcomer_followup_summary(), public.newcomer_access()
 from public, anon, authenticated;
grant execute on function public.newcomer_intake(uuid,text,text,text,text,date,boolean,text,boolean),
 public.followup_lead_set(uuid,boolean), public.newcomer_assign(uuid,uuid,uuid,integer),
 public.newcomer_record(uuid,uuid,text,text,text,text,text,date), public.newcomer_set_next_step(uuid,uuid,text,text,date),
 public.newcomer_next_step_done(uuid,uuid,text,text,text,date), public.newcomer_hand_on(uuid,uuid,text,text,integer),
 public.newcomer_close_no_response(uuid,uuid,text),
 public.newcomer_review(uuid,uuid,text,text,integer), public.newcomer_followup_board(),
 public.newcomer_attention(), public.newcomer_followup_summary(), public.newcomer_access()
 to authenticated;

-- ── Pulse Help: one more guide topic. Every earlier rule is kept as it was. ──
create or replace function training_private.help_allowed(topic text) returns boolean
language sql stable security invoker set search_path='' as $$
  select auth.uid() is not null and case
    when topic in ('memberhome','profile') then true
    when topic='treasury' then exists(select 1 from public.treasury_portal_access where user_id=auth.uid())
    when topic='all-guides' then training_private.is_pastor() and exists(
      select 1 from public.treasury_portal_access where user_id=auth.uid() and office='pastor')
    when topic='attendance' then exists(select 1 from public.service_attendance_access where user_id=auth.uid())
    when topic='pastorate' then training_private.is_pastor() or exists(select 1 from public.pastorate_assignments where user_id=auth.uid() and active)
    when topic='training' then (public.training_access()->>'allowed')::boolean
    when topic='worker-conduct' then public.staff_workspace() is not null or training_private.can_read()
    when topic='formation' then training_private.is_pastor() or exists(select 1 from public.training_placements)
    when topic='children-training' then training_private.can_edit('children') or training_private.assigned_module('children')
    when topic in ('graduation','school') then public.staff_workspace() in ('pastor','school')
    when topic='media' then public.staff_workspace() in ('pastor','media')
    when topic in ('followup','evangelism') then public.staff_workspace() in ('pastor','evangelism')
    when topic='newcomer-followup' then public.staff_workspace() in ('pastor','evangelism','attendance') or newcomer_private.is_lead()
    when topic='intake' then public.staff_workspace() in ('pastor','attendance')
    when topic in ('overview','departments','program-contacts','person-links','live','events','inquiries','dailyword','prayerwall','worker-checkin') then training_private.is_pastor()
    else false end
$$;
commit;
