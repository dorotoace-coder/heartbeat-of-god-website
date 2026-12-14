begin;

-- Deny missing workspace and role decisions before procedural NOT guards.

create or replace function newcomer_private.is_pastoral() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((auth.uid() is not null and public.staff_workspace() = 'pastor'), false)
$$;

create or replace function newcomer_private.is_lead() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((auth.uid() is not null and (newcomer_private.is_pastoral()
  or exists(select 1 from public.followup_leads where user_id = auth.uid() and active))), false)
$$;

create or replace function preparation_private.lead() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((auth.uid() is not null and training_private.is_lead_pastor()), false)
$$;

create or replace function duty_report_private.eligible(p_user uuid) returns boolean
language sql stable set search_path='' as $$
 select coalesce((exists(select 1 from auth.users u where u.id=p_user
   and u.email_confirmed_at is not null and coalesce(u.banned_until, '-infinity') <= now())
 and (exists(select 1 from public.pastorate_assignments a where a.user_id=p_user and a.active)
      or (p_user=auth.uid() and training_private.is_lead_pastor()))), false)
$$;

create or replace function member_absence_private.can_access(p_service uuid) returns boolean
language sql stable set search_path='' as $$
 select coalesce((auth.uid() is not null and (preparation_private.lead()
   or exists(select 1 from duty_report_private.reports r where r.service_id=p_service
      and r.pastor_id=auth.uid() and duty_report_private.eligible(auth.uid())))
 and exists(select 1 from duty_report_private.reports where service_id=p_service)), false)
$$;

-- Duty absence and department reports use preparation_private.lead()
-- and the EXISTS-only is_duty_pastor(), both now total predicates.

create or replace function public.record_outreach_followup(
  p_id uuid, p_contact uuid, p_outcome text, p_note text, p_next_due date, p_worker uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare contact public.outreach_contacts;
begin
  if p_id is null or p_contact is null then raise exception 'Choose a follow-up'; end if;
  select * into contact from public.outreach_contacts where id = p_contact for update;
  if not found or contact.followup_date is null or
     not coalesce((public.staff_workspace() = 'pastor' or
       (public.staff_workspace() = 'evangelism' and contact.assigned_to = auth.uid())), false) then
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
         (public.staff_workspace() = 'evangelism' and contact.assigned_to = auth.uid())), false) then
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
     (public.staff_workspace() = 'evangelism' and assigned_to = auth.uid())), false)
  returning followup_date into due;
  if not found then raise exception 'Follow-up unavailable' using errcode = '42501'; end if;
  insert into public.outreach_followup_events(id,contact_id,actor_id,outcome,note,next_due,assigned_to)
  values (gen_random_uuid(),p_contact,auth.uid(),'handoff','Handed over without a note.',due,p_worker);
end $$;

-- Even an authorized actor must explicitly confirm identity. Keep private implementations private.

create or replace function marriages_private.hm_review_invite(invite_id uuid,approve boolean,identity_checked boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare invitation marriages_private.invites;
begin
 select * into invitation from marriages_private.invites where id=invite_id for update;
 if invitation.id is null or not marriages_private.has_scope(invitation.case_id,array['counsellor']) then raise exception 'Restricted' using errcode='42501'; end if;
 perform 1 from public.hm_cases where id=invitation.case_id for update;
 if approve then
  if identity_checked is not true or invitation.claimed_by is null or invitation.expires_at<=now() or invitation.revoked_at is not null or invitation.approved_at is not null then raise exception 'Identity review and valid claim required'; end if;
  if invitation.claimed_by=auth.uid() then raise exception 'Cannot approve your own participant link'; end if;
  if (select count(*) from marriages_private.assignments where case_id=invitation.case_id and scope='participant')>=2 then raise exception 'Two participants already linked'; end if;
  if exists(select from marriages_private.assignments where case_id=invitation.case_id and user_id=invitation.claimed_by) then raise exception 'Account already assigned'; end if;
  insert into marriages_private.assignments values(invitation.case_id,invitation.claimed_by,'participant');
  update marriages_private.invites set approved_at=now() where id=invite_id;
 else update marriages_private.invites set revoked_at=now() where id=invite_id;
 end if;
 insert into marriages_private.audit(case_id,actor,object_name,operation) values(invitation.case_id,auth.uid(),'invite',case when approve then 'approve' else 'revoke' end);
end; $$;

create or replace function marriages_private.hm_person_link_account(target uuid,person uuid,account uuid,identity_checked boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not marriages_private.has_scope(target,array['counsellor']) or identity_checked is not true or not marriages_private.person_allowed(target,person) then raise exception 'Restricted' using errcode='42501';end if;
 if not exists(select from marriages_private.assignments where case_id=target and user_id=account and scope='participant') then raise exception 'Reviewed participant assignment required';end if;
 update marriages_private.people set auth_user_id=account where id=person and (auth_user_id is null or auth_user_id=account);
 if not found then raise exception 'Person already linked to a different account';end if;
 insert into marriages_private.audit(case_id,actor,object_name,operation,object_id) values(target,auth.uid(),'person_account','link',person);
end; $$;

create or replace function marriages_private.hm_person_reuse(target uuid,source_case uuid,person uuid,identity_checked boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if identity_checked is not true or not marriages_private.has_scope(target,array['counsellor']) or not marriages_private.has_scope(source_case,array['counsellor']) or not exists(select from marriages_private.case_people where case_id=source_case and person_id=person) then raise exception 'Restricted' using errcode='42501';end if;
 insert into marriages_private.case_people(case_id,person_id,linked_by) values(target,person,auth.uid()) on conflict do nothing;
 insert into marriages_private.audit(case_id,actor,object_name,operation,object_id) values(target,auth.uid(),'person','reuse',person);
end; $$;

create or replace function marriages_private.hm_person_link_member(target uuid,person uuid,member uuid,identity_checked boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if identity_checked is not true or member is null or marriages_private.hm_member_candidate(target,person) is distinct from member then raise exception 'Reviewed membership identity required' using errcode='42501';end if;
 update marriages_private.people set member_person_id=member where id=person and (member_person_id is null or member_person_id=member);
 if not found then raise exception 'Conflicting membership link requires review';end if;
 insert into marriages_private.audit(case_id,actor,object_name,operation,object_id) values(target,auth.uid(),'member_link','review',person);
end; $$;

-- Preserve the existing media draft, publication and pastoral deletion policies.
-- Permissive policies combine with OR. Remove the legacy rules by exact name.
DROP POLICY IF EXISTS "Authenticated write access for sermons" ON public.sermons;
DROP POLICY IF EXISTS "Authenticated update access for sermons" ON public.sermons;
DROP POLICY IF EXISTS "Authenticated delete access for sermons" ON public.sermons;
DROP POLICY IF EXISTS "Authenticated write access for events" ON public.events;
DROP POLICY IF EXISTS "Authenticated update access for events" ON public.events;
DROP POLICY IF EXISTS "Authenticated delete access for events" ON public.events;
DROP POLICY IF EXISTS "Authenticated read access for inquiries" ON public.inquiries;
DROP POLICY IF EXISTS "Authenticated write feed reports" ON public.feed_the_future_reports;
DROP POLICY IF EXISTS "Staff read inquiries" ON public.inquiries;
CREATE POLICY "Staff read inquiries" ON public.inquiries FOR SELECT TO authenticated
  USING (public.hbg_has_staff_role(ARRAY['owner','pastor','manager']));
DROP POLICY IF EXISTS "Staff write feed reports" ON public.feed_the_future_reports;
CREATE POLICY "Staff write feed reports" ON public.feed_the_future_reports FOR ALL TO authenticated
  USING (public.hbg_has_staff_role(ARRAY['owner','pastor','manager']))
  WITH CHECK (public.hbg_has_staff_role(ARRAY['owner','pastor','manager']));
DROP POLICY IF EXISTS "Staff manage events" ON public.events;
CREATE POLICY "Staff manage events" ON public.events FOR ALL TO authenticated
  USING (public.hbg_has_staff_role(ARRAY['owner','pastor','manager']))
  WITH CHECK (public.hbg_has_staff_role(ARRAY['owner','pastor','manager']));

commit;
