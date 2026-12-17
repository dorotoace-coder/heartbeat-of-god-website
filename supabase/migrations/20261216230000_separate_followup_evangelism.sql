begin;

-- Keep the shared identity for historical foreign keys. Existing invitations and
-- registration are labelled Follow-up worker and grant only that one workspace.
alter table public.outreach_workers add column team_access text not null default 'followup'
  check(team_access in ('none','followup','evangelism','both'));
alter table workspace_private.selection drop constraint selection_workspace_check;
alter table workspace_private.selection add constraint selection_workspace_check
 check(workspace in ('media','attendance','treasury','school','evangelism','followup'));

create function workspace_private.needs_followup(worker uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.followup_leads where user_id=worker and active)
 or exists(select from public.newcomer_followups where owner_id=worker and status in ('open','next_step'))
 or exists(select from public.outreach_contacts where assigned_to=worker and completed_at is null)
 or exists(select from public.ministry_followup_requests where assigned_to=worker and completed_at is null)
$$;
revoke all on function workspace_private.needs_followup(uuid) from public,anon,authenticated;

-- Serialize the one-time classification with handoffs. Nobody inherits both.
lock table public.followup_leads, public.newcomer_followups, public.outreach_contacts,
 public.ministry_followup_requests in share row exclusive mode;
update public.outreach_workers set team_access='evangelism'
 where not workspace_private.needs_followup(user_id);
update workspace_private.selection s set workspace='followup'
 from public.outreach_workers w where w.user_id=s.user_id and s.workspace='evangelism' and w.team_access='followup';

-- Enforce eligibility at every assignment boundary, including imports and absence
-- follow-ups. Lock the recipient against concurrent changes to team access.
create function workspace_private.require_followup_worker() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 if tg_table_name='followup_leads' then
   if not new.active then return new; end if;
   recipient:=new.user_id;
 elsif tg_table_name='newcomer_followups' then recipient:=new.owner_id;
 else recipient:=new.assigned_to;
 end if;
 if recipient is null then return new; end if;
 perform 1 from public.outreach_workers w join auth.users u on u.id=w.user_id
 where w.user_id=recipient and w.team_access in ('followup','both')
 and u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now() for share of w;
 if not found then raise exception 'Choose an active Follow-up worker' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function workspace_private.require_followup_worker() from public,anon,authenticated;
create trigger eligible_followup before insert or update of assigned_to on public.outreach_contacts
 for each row execute function workspace_private.require_followup_worker();
create trigger eligible_followup before insert or update of assigned_to on public.ministry_followup_requests
 for each row execute function workspace_private.require_followup_worker();
create trigger eligible_followup before insert or update of owner_id on public.newcomer_followups
 for each row execute function workspace_private.require_followup_worker();
create trigger eligible_followup before insert or update of user_id,active on public.followup_leads
 for each row execute function workspace_private.require_followup_worker();

create or replace function public.staff_workspaces() returns text[]
language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then array[]::text[]
   when exists(select 1 from public.profiles where id=auth.uid() and role='owner')
     or exists(select 1 from public.treasury_portal_access where user_id=auth.uid() and office='pastor')
   then array['pastor']::text[]
   else array(select distinct department from (
     select 'media' as department from public.media_vault_staff where user_id=auth.uid()
     union all select 'attendance' from public.service_attendance_access where user_id=auth.uid() and can_submit
     union all select 'treasury' from public.treasury_portal_access where user_id=auth.uid() and office='treasury_leader'
     union all select 'school' from public.foundation_teachers where id=auth.uid()
     union all select 'evangelism' from public.outreach_workers where user_id=auth.uid() and team_access in ('evangelism','both')
     union all select 'followup' from public.outreach_workers where user_id=auth.uid() and team_access in ('followup','both')
   ) roles order by department) end
$$;

-- Evangelism sees handoff recipients and its own unassigned visits, never the board.
alter policy outreach_directory on public.outreach_workers using (
 public.staff_workspace()='pastor' or
 (public.staff_workspace() in ('followup','evangelism') and team_access in ('followup','both')));
alter policy outreach_contact_read on public.outreach_contacts using (
 public.staff_workspace()='pastor' or
 (public.staff_workspace()='followup' and assigned_to=auth.uid()) or
 (public.staff_workspace()='evangelism' and followup_date is null and exists(
   select from public.outreach_visits v where v.id=visit_id and v.recorded_by=auth.uid())));
alter policy ministry_followup_read on public.ministry_followup_requests using (
 public.staff_workspace()='pastor' or (public.staff_workspace()='followup' and assigned_to=auth.uid()));

create or replace function public.create_ministry_followup(
  p_id uuid,p_name text,p_phone text,p_kind text,p_due date,p_worker uuid,p_permission boolean,
  p_directory_key text default null
) returns void language plpgsql security definer set search_path='' as $$
declare
  workspace text := public.staff_workspace();
  existing public.ministry_followup_requests;
  contact record;
begin
  if auth.uid() is null or coalesce(workspace,'') not in ('pastor','followup') or
     (workspace <> 'pastor' and p_worker is distinct from auth.uid()) then
    raise exception 'Follow-up access required' using errcode='42501';
  end if;
  -- Same rule as reading the directory: only the owner account may link to it.
  if p_directory_key is not null and
     not exists(select 1 from public.profiles where id=auth.uid() and role='owner') then
    raise exception 'Directory access required' using errcode='42501';
  end if;
  if p_id is null or length(trim(coalesce(p_name,''))) not between 1 and 160 or
     length(coalesce(p_phone,''))>80 or p_kind is null or p_kind not in ('visitor','ministry') or
     p_due is null or p_permission is distinct from true or
     (p_worker is not null and not exists(select 1 from public.outreach_workers where user_id=p_worker)) then
    raise exception 'Check the follow-up details';
  end if;
  select * into existing from public.ministry_followup_requests where id=p_id;
  if found then
    if existing.recorded_by=auth.uid() and existing.full_name=trim(p_name) and
       existing.phone is not distinct from nullif(trim(p_phone),'') and existing.kind=p_kind and
       existing.followup_date=p_due and existing.assigned_to is not distinct from p_worker and
       existing.directory_import_key is not distinct from p_directory_key and
       existing.completed_at is null then return; end if;
    raise exception 'Request identifier already used' using errcode='23505';
  end if;
  if p_due < (now() at time zone 'Africa/Lagos')::date then raise exception 'Choose a current or future date'; end if;
  if p_directory_key is not null then
    select c.display_name, c.relationship into contact
      from public.program_directory_current() c where c.import_key=p_directory_key;
    if not found or trim(contact.display_name) <> trim(p_name) then
      raise exception 'Directory contact changed' using errcode='HB003';
    end if;
    if contact.relationship='review' then
      raise exception 'Directory contact needs review' using errcode='HB002';
    end if;
    if exists(select 1 from public.ministry_followup_requests
       where directory_import_key=p_directory_key and closure_outcome='declined') then
      raise exception 'Contact asked for no further contact' using errcode='HB004';
    end if;
    if exists(select 1 from public.ministry_followup_requests
       where directory_import_key=p_directory_key and completed_at is null) then
      raise exception 'An open follow-up already exists for this contact' using errcode='HB001';
    end if;
  end if;
  begin
    insert into public.ministry_followup_requests(id,kind,full_name,phone,contact_permission,followup_date,assigned_to,recorded_by,directory_import_key)
    values(p_id,p_kind,trim(p_name),nullif(trim(p_phone),''),true,p_due,p_worker,auth.uid(),p_directory_key);
  exception when unique_violation then
    -- A simultaneous save for the same contact reached the index first.
    if p_directory_key is not null and exists(select 1 from public.ministry_followup_requests
       where directory_import_key=p_directory_key and completed_at is null and id<>p_id) then
      raise exception 'An open follow-up already exists for this contact' using errcode='HB001';
    end if;
    raise;
  end;
end $$;

create or replace function public.record_ministry_followup(
  p_id uuid,p_contact uuid,p_outcome text,p_note text,p_next_due date,p_worker uuid
) returns void language plpgsql security definer set search_path='' as $$
declare request public.ministry_followup_requests; workspace text := public.staff_workspace();
begin
  if auth.uid() is null or coalesce(workspace,'') not in ('pastor','followup') then
    raise exception 'Follow-up access required' using errcode='42501';
  end if;
  select * into request from public.ministry_followup_requests where id=p_contact for update;
  if not found or not (workspace='pastor' or request.assigned_to=auth.uid()) or
     (workspace<>'pastor' and request.assigned_to is null) then
    raise exception 'Follow-up unavailable' using errcode='42501';
  end if;
  -- Retry only an exact previously confirmed event; never overwrite its contents.
  if exists(select 1 from public.ministry_followup_events where id=p_id and contact_id=p_contact and actor_id=auth.uid()
    and outcome=p_outcome and note=trim(p_note) and next_due is not distinct from p_next_due
    and assigned_to is not distinct from p_worker) then return; end if;
  if request.completed_at is not null then raise exception 'Follow-up is closed'; end if;
  if p_id is null or p_outcome is null or p_outcome not in ('no_answer','conversation','completed','declined','handoff') or
     length(trim(coalesce(p_note,''))) not between 1 and 500 then raise exception 'Choose an outcome and enter a note'; end if;
  if p_outcome in ('no_answer','conversation','handoff') and
     (p_next_due is null or p_next_due<(now() at time zone 'Africa/Lagos')::date) then raise exception 'Choose the next date'; end if;
  if p_outcome in ('completed','declined') and p_next_due is not null then raise exception 'Closed requests have no next date'; end if;
  if p_outcome='handoff' then
    if p_worker is null or p_worker is not distinct from request.assigned_to or
       not exists(select 1 from public.outreach_workers where user_id=p_worker) then raise exception 'Choose another worker'; end if;
  elsif p_worker is not null then raise exception 'Worker is only used for a handoff'; end if;
  update public.ministry_followup_requests set
    followup_date=coalesce(p_next_due,followup_date),
    assigned_to=case when p_outcome='handoff' then p_worker else assigned_to end,
    completed_at=case when p_outcome in ('completed','declined') then now() else null end,
    closure_outcome=case when p_outcome in ('completed','declined') then p_outcome else null end
  where id=p_contact;
  insert into public.ministry_followup_events(id,contact_id,actor_id,outcome,note,next_due,assigned_to)
    values(p_id,p_contact,auth.uid(),p_outcome,trim(p_note),p_next_due,p_worker);
end $$;

create or replace function public.record_outreach_followup(
  p_id uuid, p_contact uuid, p_outcome text, p_note text, p_next_due date, p_worker uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare contact public.outreach_contacts;
begin
  if p_id is null or p_contact is null then raise exception 'Choose a follow-up'; end if;
  select * into contact from public.outreach_contacts where id = p_contact for update;
  if not found or contact.followup_date is null or
     not coalesce((public.staff_workspace() = 'pastor' or
       (public.staff_workspace() = 'followup' and contact.assigned_to = auth.uid())), false) then
    raise exception 'Follow-up unavailable' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.outreach_followup_events
    where id = p_id and contact_id = p_contact and actor_id = auth.uid()
      and outcome = p_outcome and note = trim(p_note)
      and next_due is not distinct from p_next_due
      and assigned_to is not distinct from p_worker
  ) then return; end if;
  if contact.completed_at is not null then raise exception 'Follow-up unavailable' using errcode = '42501'; end if;
  if p_outcome is null or p_outcome not in ('no_answer', 'conversation', 'completed', 'declined', 'handoff') or
     length(trim(coalesce(p_note, ''))) not between 1 and 500 then
    raise exception 'Choose an outcome and enter a note';
  end if;
  if p_outcome in ('no_answer', 'conversation', 'handoff') and
     (p_next_due is null or p_next_due < current_date) then
    raise exception 'Choose the next follow-up date';
  end if;
  if p_outcome in ('completed', 'declined') and p_next_due is not null then
    raise exception 'A closed follow-up has no next date';
  end if;
  if p_outcome = 'handoff' then
    if p_worker is null or p_worker = contact.assigned_to or
       not exists (select 1 from public.outreach_workers where user_id = p_worker) then
      raise exception 'Choose another outreach worker';
    end if;
  elsif p_worker is not null then
    raise exception 'A worker is only needed for a handoff';
  end if;
  update public.outreach_contacts set
    followup_date = case when p_outcome in ('completed', 'declined') then followup_date else p_next_due end,
    assigned_to = case when p_outcome = 'handoff' then p_worker else assigned_to end,
    completed_at = case when p_outcome in ('completed', 'declined') then now() else null end,
    closure_outcome = case when p_outcome in ('completed', 'declined') then p_outcome else null end
  where id = p_contact;
  insert into public.outreach_followup_events
    (id, contact_id, actor_id, outcome, note, next_due, assigned_to)
  values (p_id, p_contact, auth.uid(), p_outcome, trim(p_note), p_next_due, p_worker);
end $$;

create or replace function public.complete_outreach_followup(p_contact uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare contact public.outreach_contacts;
begin
  select * into contact from public.outreach_contacts where id = p_contact for update;
  if not found or contact.followup_date is null or
    not coalesce((public.staff_workspace() = 'pastor' or
         (public.staff_workspace() = 'followup' and contact.assigned_to = auth.uid())), false) then
    raise exception 'Follow-up unavailable' using errcode = '42501';
  end if;
  if contact.completed_at is not null then return; end if;
  update public.outreach_contacts set completed_at = now(), closure_outcome = 'completed' where id = p_contact;
  insert into public.outreach_followup_events(id,contact_id,actor_id,outcome,note)
  values (gen_random_uuid(),p_contact,auth.uid(),'completed','Completed without a note.');
end $$;

create or replace function public.assign_outreach_followup(p_contact uuid,p_worker uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare due date;
begin
  if not exists(select 1 from public.outreach_workers where user_id = p_worker) then
    raise exception 'Choose an outreach worker';
  end if;
  update public.outreach_contacts set assigned_to = p_worker
  where id = p_contact and followup_date is not null and completed_at is null and assigned_to is distinct from p_worker and
    coalesce((public.staff_workspace() = 'pastor' or
     (public.staff_workspace() = 'followup' and assigned_to = auth.uid())), false)
  returning followup_date into due;
  if not found then raise exception 'Follow-up unavailable' using errcode = '42501'; end if;
  insert into public.outreach_followup_events(id,contact_id,actor_id,outcome,note,next_due,assigned_to)
  values (gen_random_uuid(),p_contact,auth.uid(),'handoff','Handed over without a note.',due,p_worker);
end $$;

create or replace function newcomer_private.is_lead() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((auth.uid() is not null and (newcomer_private.is_pastoral()
  or (coalesce(public.staff_workspace(),'')='followup' and exists(select 1 from public.followup_leads where user_id = auth.uid() and active)))), false)
$$;

create or replace function newcomer_private.can_read(p_followup uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (newcomer_private.is_lead()
  or (coalesce(public.staff_workspace(),'')='followup' and exists(select 1 from public.newcomer_followups where id = p_followup and owner_id = auth.uid())))
$$;

create or replace function public.newcomer_followup_board()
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
  and (newcomer_private.can_read(f.id))
  and (f.status in ('open','next_step','no_response') or f.closed_at > now() - interval '30 days')
 order by f.registered_at desc, f.id
 limit 500
$$;

create or replace function public.newcomer_record(p_request uuid, p_followup uuid, p_step text, p_outcome text, p_note text,
 p_next_action text default null, p_next_detail text default null, p_next_due date default null) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),''); kind text; cp public.newcomer_checkpoints;
 steps text[] := array['welcome','call','visit'];
begin
 if coalesce(public.staff_workspace(),'') not in ('pastor','followup') then
  raise exception 'Follow-up access required' using errcode='42501';
 end if;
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

create or replace function public.newcomer_set_next_step(p_request uuid, p_followup uuid, p_action text, p_detail text, p_due date) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups;
begin
 if coalesce(public.staff_workspace(),'') not in ('pastor','followup') then
  raise exception 'Follow-up access required' using errcode='42501';
 end if;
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

create or replace function public.newcomer_next_step_done(p_request uuid, p_followup uuid, p_note text,
 p_next_action text default null, p_next_detail text default null, p_next_due date default null) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),'');
begin
 if coalesce(public.staff_workspace(),'') not in ('pastor','followup') then
  raise exception 'Follow-up access required' using errcode='42501';
 end if;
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

create or replace function public.newcomer_close_no_response(p_request uuid, p_followup uuid, p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),''); tries record;
begin
 if coalesce(public.staff_workspace(),'') not in ('pastor','followup') then
  raise exception 'Follow-up access required' using errcode='42501';
 end if;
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

create or replace function public.newcomer_followup_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not (newcomer_private.is_lead() or coalesce(public.staff_workspace(),'') in ('attendance','followup')) then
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

create or replace function member_absence_private.read(p_service uuid,p_search text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare query text:=left(trim(coalesce(p_search,'')),80);
begin
 if not member_absence_private.can_access(p_service) then
  raise exception 'Duty pastor assignment required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'available',exists(select 1 from public.pulse_services s where s.id=p_service
    and (s.service_date+s.service_time) at time zone 'Africa/Lagos'<=now()),
  'members',coalesce((select jsonb_agg(to_jsonb(m) order by m.name) from (
    select p.id,p.full_name as name from public.congregation_people p
    where member_absence_private.is_member(p.id)
     and strpos(lower(p.full_name),lower(query))>0
     and not exists(select 1 from member_absence_private.entries e where e.service_id=p_service and e.person_id=p.id and e.corrected_at is null)
    order by p.full_name,p.id limit 35) m),'[]'),
  'workers',coalesce((select jsonb_agg(jsonb_build_object('id',w.user_id,'name',w.full_name) order by w.full_name)
    from public.outreach_workers w join auth.users u on u.id=w.user_id and w.team_access in ('followup','both')
    where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()),'[]'),
  'entries',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'reason',e.reason,
    'followup',f.id,'worker',coalesce(w.full_name,case when f.assigned_to is not null then 'Assigned worker' end),
    'due',f.followup_date,'closure',f.closure_outcome) order by p.full_name)
    from member_absence_private.entries e join public.congregation_people p on p.id=e.person_id
    left join public.ministry_followup_requests f on f.id=e.followup_id
    left join public.outreach_workers w on w.user_id=f.assigned_to
    where e.service_id=p_service and e.corrected_at is null),'[]')
 );
end $$;

create or replace function member_absence_private.write(p_service uuid,p_person uuid,p_reason text,p_worker uuid,p_permission boolean,p_correct boolean)
returns void language plpgsql security definer set search_path='' as $$
declare service public.pulse_services; e member_absence_private.entries;
 person public.congregation_people; task uuid; actor uuid:=auth.uid();
begin
 -- Keep the assignment stable for this write, including concurrent report reassignment.
 perform 1 from duty_report_private.reports where service_id=p_service for update;
 if not member_absence_private.can_access(p_service) then
  raise exception 'Duty pastor assignment required' using errcode='42501';
 end if;
 select * into strict service from public.pulse_services where id=p_service;
 if (service.service_date+service.service_time) at time zone 'Africa/Lagos'>now() then
  raise exception 'Record absences once the service has started';
 end if;
 -- Serialize by member so opt-outs and repeat assignments use the saved history.
 select * into strict person from public.congregation_people where id=p_person for update;
 select * into e from member_absence_private.entries where service_id=p_service and person_id=p_person for update;
 if p_correct is true then
  if e.person_id is null or e.corrected_at is not null then return; end if;
  update public.ministry_followup_requests set completed_at=now(),closure_outcome='corrected'
   where id=e.followup_id and completed_at is null;
  update member_absence_private.entries set corrected_at=now(),corrected_by=actor
   where service_id=p_service and person_id=p_person;
  return;
 end if;
 if not member_absence_private.is_member(p_person) then raise exception 'Choose a reviewed member'; end if;
 if p_reason is not null and p_reason not in ('sick','travel','work','family','transport','online','conflict','moved','no_response','other') then
  raise exception 'Choose a valid reason';
 end if;
 if e.person_id is not null and e.corrected_at is null and (e.followup_id is not null or p_worker is null) then return; end if;
 if p_worker is not null then
  if p_permission is distinct from true then raise exception 'Confirm permission to contact the member'; end if;
  if not exists(select 1 from public.outreach_workers w join auth.users u on u.id=w.user_id and w.team_access in ('followup','both')
    where w.user_id=p_worker and u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()) then
   raise exception 'Choose an active follow-up worker';
  end if;
  if exists(select 1 from member_absence_private.task_members history join public.ministry_followup_requests f on f.id=history.task_id
    where history.person_id=p_person and f.closure_outcome='declined') then raise exception 'This member asked for no further contact'; end if;
  task:=gen_random_uuid();
  insert into public.ministry_followup_requests(id,kind,full_name,phone,contact_permission,followup_date,assigned_to,recorded_by)
   values(task,'absentee',person.full_name,nullif(left(trim(person.phone),80),''),true,(now() at time zone 'Africa/Lagos')::date+3,p_worker,actor);
  insert into member_absence_private.task_members(task_id,person_id) values(task,p_person);
 end if;
 insert into member_absence_private.entries(service_id,person_id,reason,recorded_by,followup_id)
  values(p_service,p_person,p_reason,actor,task)
  on conflict(service_id,person_id) do update set reason=excluded.reason, recorded_by=excluded.recorded_by,
   recorded_at=now(),corrected_at=null,corrected_by=null,followup_id=excluded.followup_id;
end $$;

create or replace function training_private.assigned_module(p_module text) returns boolean
language sql stable security invoker set search_path='' as $$
  select auth.uid() is not null and (
    (p_module not in ('follow-up','evangelism') and exists(select 1 from public.training_enrolments e where e.module_id=p_module and
      (training_private.owns(e.learner_id) or e.reviewer_id=auth.uid())))
    or case p_module
      when 'media' then public.staff_workspace()='media'
      when 'treasury' then exists(select 1 from public.treasury_portal_access where user_id=auth.uid())
      when 'foundation' then public.staff_workspace()='school'
      when 'evangelism' then public.staff_workspace()='evangelism'
      when 'follow-up' then public.staff_workspace()='followup'
      when 'ministers' then exists(select 1 from public.pastorate_assignments where user_id=auth.uid() and active)
      else false end
  )
$$;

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
    when topic in ('followup','evangelism') then public.staff_workspace() in ('pastor',topic)
    when topic='newcomer-followup' then public.staff_workspace() in ('pastor','followup','attendance') or newcomer_private.is_lead()
    when topic='intake' then public.staff_workspace() in ('pastor','attendance')
    when topic in ('overview','departments','program-contacts','person-links','live','events','inquiries','dailyword','prayerwall','worker-checkin') then training_private.is_pastor()
    else false end
$$;

create or replace view workspace_private.practice_roster as
select a.worker,a.department
from (
  select user_id as worker, 'Media' as department from public.media_vault_staff
  union all select user_id,'Attendance' from public.service_attendance_access where can_submit
  union all select distinct user_id,'Treasury' from public.treasury_portal_access where office='treasury_leader'
  union all select user_id,'Pastorate' from public.pastorate_assignments where active
  union all select id,'Foundation School' from public.foundation_teachers
  union all select user_id,'Evangelism' from public.outreach_workers where team_access in ('evangelism','both')
  union all select user_id,'Follow-up' from public.outreach_workers where team_access in ('followup','both')
) a join auth.users u on u.id=a.worker
where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now();

create or replace function workspace_private.practice(p_department text, p_action text, p_choices text[], p_attempt integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  progress workspace_private.practice_progress;
  expected text[];
  points integer;
  ws text := public.staff_workspace();
begin
  if me is null or not exists(select from workspace_private.practice_roster r
     where r.worker=me and r.department=p_department)
     or (p_department <> 'Pastorate' and ws is distinct from 'pastor' and ws is distinct from
        case p_department when 'Foundation School' then 'school' when 'Follow-up' then 'followup' else lower(p_department) end)
  then raise exception 'Current assignment required' using errcode='42501'; end if;

  if p_action='start' then
    insert into workspace_private.practice_progress(worker,department)
    values(me,p_department) on conflict do nothing;
  end if;
  select * into progress from workspace_private.practice_progress
    where worker=me and department=p_department for update;
  if p_action is null or p_action not in ('status','start','practice','assess') then
    raise exception 'Unknown action';
  end if;
  if p_action in ('practice','assess') then
    if progress.worker is null then raise exception 'Start practice first'; end if;
    if (array_length(p_choices,1)=2 and array_ndims(p_choices)=1 and array_lower(p_choices,1)=1
        and p_choices[1] in ('a','b','c') and p_choices[2] in ('a','b','c')) is not true
    then raise exception 'Select both answers'; end if;
    -- Two practice decisions followed by two assessed decisions.
    expected := case p_department
      when 'Media' then array['b','c','b','a']
      when 'Attendance' then array['a','c','b','c']
      when 'Treasury' then array['c','b','a','b']
      when 'Pastorate' then array['b','a','c','a']
      when 'Foundation School' then array['c','a','b','b']
      when 'Evangelism' then array['a','b','c','b']
      when 'Follow-up' then array['b','c','a','c']
    end;
    if p_action='practice' then
      if p_choices = expected[1:2] and progress.practised_at is null then
        update workspace_private.practice_progress set practised_at=now()
          where worker=me and department=p_department returning * into progress;
      end if;
    elsif progress.practised_at is null then
      raise exception 'Complete practice first';
    elsif progress.completed_at is null and progress.attempts=p_attempt then
      -- A retry of the same submission cannot count twice or undo completion.
      points := (p_choices[1]=expected[3])::integer + (p_choices[2]=expected[4])::integer;
      update workspace_private.practice_progress set score=points, attempts=attempts+1,
        completed_at=case when points=2 then now() end
        where worker=me and department=p_department returning * into progress;
    end if;
  end if;
  return to_jsonb(progress)-'worker';
end $$;

create or replace view workspace_private.worker_guidance as
with topics(department,workspace,route,module,tour_version) as (values
  ('Attendance','attendance','attendance',null,1),
  ('Foundation School','school','school','foundation',1),
  ('Media','media','media','media',1),
  ('Treasury','treasury','treasury','treasury',1),
  ('Pastorate','pastor','pastorate','ministers',1),
  ('Follow-up','followup','followup','follow-up',1),
  ('Evangelism','evangelism','evangelism','evangelism',1)
)
select r.worker,r.department,t.route,item.kind,item.revision,item.course
from workspace_private.practice_roster r join topics t using(department)
cross join lateral (
  select 'tour' as kind,t.tour_version as revision,null::text as course
  where t.tour_version > 1 or not exists (
    select from workspace_private.practice_progress p where p.worker=r.worker and p.department=r.department
  )
  union all
  select 'course',m.revision,m.id from public.training_modules m
  where m.id=t.module and m.status='published'
    and training_private.assigned_module(m.id)
    and not exists (
      select from public.training_progress p join public.training_learners l on l.id=p.learner_id
      where l.user_id=r.worker and p.module_id=m.id and p.revision=m.revision
        and (p.quiz_passed or p.approved_at is not null)
    )
) item
where r.worker=auth.uid()
  and (public.staff_workspace() in (t.workspace,'pastor') or r.department='Pastorate');

create or replace function public.pastor_staff_access()
returns table(user_id uuid, email text, full_name text, department text, account_confirmed boolean, last_sign_in_at timestamptz, designation text)
language sql stable security definer set search_path = '' as $$
  with roles as (
    select user_id, office::text as department from public.treasury_portal_access
    union all
    select id, 'administrator'::text from public.profiles where role = 'owner'
    union all
    select user_id, 'media'::text from public.media_vault_staff
    union all
    select user_id, case when can_submit then 'attendance' else 'service_lead' end
      from public.service_attendance_access
    union all
    select id, 'foundation_school'::text from public.foundation_teachers
    union all
    select user_id, 'evangelism'::text from public.outreach_workers where team_access in ('evangelism','both')
    union all select user_id, 'followup' from public.outreach_workers where team_access in ('followup','both')
  ), assignments as (
    select roles.user_id,
      case when bool_or(roles.department = 'pastor') then 'pastor'
           when bool_or(roles.department = 'administrator') then 'administrator'
           when count(distinct roles.department) = 1 then min(roles.department)
           else 'multiple_assignments' end as department
    from roles group by roles.user_id
  )
  select u.id, u.email::text,
    coalesce(nullif(trim(p.full_name), ''), nullif(trim(t.full_name), ''),
             nullif(trim(o.full_name), ''), u.email::text),
    a.department, u.email_confirmed_at is not null, u.last_sign_in_at, d.designation
  from assignments a
  join auth.users u on u.id = a.user_id
  left join public.profiles p on p.id = a.user_id
  left join public.foundation_teachers t on t.id = a.user_id
  left join public.outreach_workers o on o.user_id = a.user_id
  left join public.staff_designations d on d.user_id = a.user_id
  where public.staff_workspace() = 'pastor'
  order by case when a.department = 'pastor' then 0 when a.department = 'administrator' then 1 else 2 end,
           lower(coalesce(nullif(trim(p.full_name), ''), u.email::text));
$$;

create or replace function public.program_directory_current()
returns table(
 import_key text, display_name text, email text, phone_original text,
 programs jsonb, review_flags jsonb, relationship text, attendance text,
 worker_match boolean, member_match boolean, worker_departments text[], review_reasons text[]
)
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role='owner') then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 return query
 with dir as (
  select d.*, regexp_replace(d.phone_original,'[^0-9]','','g') as digits
  from public.program_outreach_directory d
 ), staff as (
  select user_id, 'evangelism'::text as department from public.outreach_workers where team_access in ('evangelism','both')
    union all select user_id, 'followup' from public.outreach_workers where team_access in ('followup','both')
  union select user_id, 'media' from public.media_vault_staff
  union select user_id, 'attendance' from public.service_attendance_access where can_submit
  union select user_id, 'treasury' from public.treasury_portal_access
  union select id, 'school' from public.foundation_teachers
 ), staff_email as (
  select lower(trim(u.email)) as email, array_agg(distinct s.department order by s.department) as departments
  from auth.users u join staff s on s.user_id=u.id group by 1
 ), members as (
  select lower(trim(m.email)) as email, regexp_replace(coalesce(m.phone,''),'[^0-9]','','g') as digits, m.person_id
  from public.member_profile_intake m
  where m.reviewed_at is not null and m.person_id is not null and m.member_type='member'
 ), linked as (
  select l.source_key, l.person_id from public.person_source_links l
  where l.source_type='directory_contact' and l.unlinked_at is null
 ), evidence as (
  select d.*,
   se.departments,
   (exists(select 1 from members m where m.email=d.email and length(d.digits)>=7 and m.digits=d.digits)
    or exists(select 1 from linked k join members m on m.person_id=k.person_id where k.source_key=d.import_key)) as is_member,
   array_remove(array[
    case when jsonb_array_length(d.review_flags)>0 then 'import_flag' end,
    case when exists(select 1 from dir x where x.email=d.email and x.import_key<>d.import_key) then 'shared_email' end,
    case when length(d.digits)>=7 and exists(select 1 from dir x where x.digits=d.digits and x.email<>d.email) then 'shared_phone' end,
    case when exists(select 1 from members m where m.email=d.email and m.digits<>d.digits
      and not exists(select 1 from linked k where k.source_key=d.import_key and k.person_id=m.person_id)) then 'member_details_differ' end
   ], null) as reasons,
   exists(select 1 from public.mta_registrations r join public.mta_event_attendance a on a.registration_id=r.id
    where lower(trim(r.email))=d.email and not a.reversed and length(d.digits)>=7
    and regexp_replace(coalesce(r.phone,''),'[^0-9]','','g')=d.digits) as attended
  from dir d left join staff_email se on se.email=d.email
 ) select e.import_key, e.display_name, e.email, e.phone_original, e.programs, e.review_flags,
  case when cardinality(e.reasons)>0 then 'review' when e.departments is not null then 'worker'
   when e.is_member then 'member' else 'unconfirmed' end,
  case when cardinality(e.reasons)>0 then 'unknown' when e.attended then 'mta_attended' else 'unknown' end,
  e.departments is not null, e.is_member, coalesce(e.departments, '{}'::text[]), e.reasons
 from evidence e order by e.display_name, e.import_key;
end $$;

create or replace function public.leadership_state() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare snapshot jsonb;
begin
 if preparation_private.lead() is not true or public.staff_workspace() is distinct from 'pastor' then
  raise exception 'Lead Pastor required' using errcode='42501';
 end if;
 with directory as (
  select u.id, coalesce(nullif(trim(p.full_name),''),t.full_name,o.full_name,a.display_name,m.full_name) as name,
   p.department_id as team, nullif(trim(p.full_name),'') is not null as named,
   t.id is not null as teacher, coalesce(o.team_access in ('followup','both'),false) as outreach,
   coalesce(o.team_access,'none') as teams, coalesce(f.active,false) as lead,
   a.user_id is not null as pastor,
   (t.id is null and o.user_id is null and not exists(select from public.media_vault_staff where user_id=u.id)
    and not exists(select from public.service_attendance_access where user_id=u.id)
    and not exists(select from public.treasury_portal_access where user_id=u.id)) as available
  from auth.users u left join public.profiles p on p.id=u.id
  left join public.foundation_teachers t on t.id=u.id
  left join public.outreach_workers o on o.user_id=u.id
  left join public.followup_leads f on f.user_id=u.id
  left join public.pastorate_assignments a on a.user_id=u.id and a.active
  left join public.member_profile_intake m on m.user_id=u.id and m.reviewed_at is not null
  where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()
 ), eligible as (
  select d.*,count(*) over (partition by lower(trim(name)))>1 as ambiguous from directory d
  where nullif(trim(name),'') is not null and position('@' in name)=0
 )
 select jsonb_build_object(
  'people',coalesce((select jsonb_agg(to_jsonb(e) order by e.name,e.id) from eligible e),'[]'),
  'departments',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'head',h.leader_id)
    order by d.name,d.id) from public.departments d left join workspace_private.department_heads h on h.department_id=d.id
    where nullif(trim(d.name),'') is not null),'[]'),
  'routes',coalesce((select jsonb_agg(jsonb_build_object('worker',worker_id,'leader',leader_id,'department',department_id)
    order by worker_id) from duty_absence_private.routes),'[]'),
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'date',starts_on,'teacher',teacher_id)
    order by starts_on desc,id) from public.foundation_classes),'[]'),
  'welfare',(select pastor_id from workspace_private.welfare_pastor)
 ) into snapshot;
 return snapshot || jsonb_build_object('revision',md5(snapshot::text));
end $$;

create or replace function public.leadership_save(p_revision text,p_action text,p_person uuid,
 p_target uuid default null,p_workers uuid[] default '{}',p_date date default null,p_title text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; person jsonb; address text; worker uuid;
begin
 if preparation_private.lead() is not true or public.staff_workspace() is distinct from 'pastor' then
  raise exception 'Lead Pastor required' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtext('pulse-leadership'));
 if p_action='department' then
  lock table duty_absence_private.routes in share row exclusive mode;
 elsif p_action='class' then
  perform 1 from public.foundation_classes where id=p_target for update;
 elsif p_action='welfare' then
  perform 1 from public.pastorate_assignments where user_id=p_person for update;
 elsif p_action in ('lead','release','teams') then
  perform 1 from public.outreach_workers where user_id=p_person for update;
  perform 1 from public.followup_leads where user_id=p_person for update;
 end if;
 snapshot:=public.leadership_state();
 if p_revision is distinct from snapshot->>'revision' then
  raise exception 'Assignments changed' using errcode='40001';
 end if;
 select value into person from jsonb_array_elements(snapshot->'people') where value->>'id'=p_person::text;
 if p_person is null then
  if p_action not in ('welfare','department') then raise exception 'Choose a person'; end if;
 elsif person is null or (person->>'ambiguous')::boolean then
  raise exception 'Choose a verified person with a distinct name' using errcode='22023';
 end if;
 case p_action
 when 'teams' then
  if (p_title='none' and person->>'teams'='none') or (person->>'named')::boolean is not true or p_title is null or p_title not in ('none','followup','evangelism','both') then
   raise exception 'Choose the workspaces to grant';
  end if;
  if p_title in ('none','evangelism') and workspace_private.needs_followup(p_person) then
   raise exception 'Transfer open cases and release the lead first' using errcode='HB091';
  end if;
  if exists(select from public.profiles where id=p_person and role='owner')
    or exists(select from public.treasury_portal_access where user_id=p_person and office='pastor') then
    raise exception 'Pastoral oversight already assigned';
  end if;
  insert into public.outreach_workers(user_id,full_name,team_access)
  values(p_person,person->>'name',p_title)
  on conflict(user_id) do update set team_access=excluded.team_access;
  delete from workspace_private.selection where user_id=p_person and workspace in ('followup','evangelism')
   and p_title not in ('both',workspace);
 when 'teacher','outreach' then
  if (person->>'available')::boolean is not true then raise exception 'Check existing assignment'; end if;
  select email into strict address from auth.users where id=p_person and email_confirmed_at is not null
   and email is not null and coalesce(banned_until,'-infinity')<=now() for update;
  if p_action='teacher' then
   if p_date is null or p_date>(now() at time zone 'Africa/Lagos')::date then raise exception 'Check training date'; end if;
   perform public.register_foundation_teacher(address,person->>'name',p_date);
  else
   perform public.register_outreach_worker(address,person->>'name');
  end if;
 when 'class' then
  if (person->>'teacher')::boolean is not true then raise exception 'Choose a trained teacher'; end if;
  if p_target is null then
   if nullif(trim(p_title),'') is null or length(p_title)>160 or p_date is null or extract(dow from p_date)<>0 then
    raise exception 'Check class name and Sunday';
   end if;
   insert into public.foundation_classes(title,starts_on,teacher_id) values(trim(p_title),p_date,p_person);
  else
   update public.foundation_classes set teacher_id=p_person where id=p_target;
   if not found then raise exception 'Choose an existing class'; end if;
  end if;
 when 'lead','release' then
  perform public.followup_lead_set(p_person,p_action='lead');
 when 'welfare' then
  if p_person is null then
   delete from workspace_private.welfare_pastor;
  else
   if (person->>'pastor')::boolean is not true then raise exception 'Choose an active pastor'; end if;
   insert into workspace_private.welfare_pastor(pastor_id,appointed_by) values(p_person,auth.uid())
    on conflict(singleton) do update set pastor_id=excluded.pastor_id,appointed_by=auth.uid(),appointed_at=now();
  end if;
 when 'department' then
  if not exists(select from jsonb_array_elements(snapshot->'departments') d where d->>'id'=p_target::text)
   or p_workers is null then raise exception 'Choose a department and confirm workers'; end if;
  if p_person is null and cardinality(p_workers)>0 then raise exception 'Choose a leader'; end if;
  if p_person is not null and (person->>'named')::boolean is not true then raise exception 'Profile name required'; end if;
  foreach worker in array p_workers loop
   if worker=p_person or not exists(select from jsonb_array_elements(snapshot->'people') w
     where w->>'id'=worker::text and (w->>'ambiguous')::boolean=false)
    or exists(select from duty_absence_private.routes r where r.worker_id=worker and r.department_id is distinct from p_target)
   then raise exception 'Check worker or existing route' using errcode='22023'; end if;
  end loop;
  delete from duty_absence_private.routes where department_id=p_target;
  if p_person is null then
   delete from workspace_private.department_heads where department_id=p_target;
  else
   insert into workspace_private.department_heads(department_id,leader_id,appointed_by) values(p_target,p_person,auth.uid())
    on conflict(department_id) do update set leader_id=excluded.leader_id,appointed_by=auth.uid(),appointed_at=now();
   insert into duty_absence_private.routes(worker_id,leader_id,department_id)
    select w,p_person,p_target from unnest(p_workers) as w;
  end if;
 else raise exception 'Unknown assignment' using errcode='22023';
 end case;
 return public.leadership_state();
end $$;

commit;
