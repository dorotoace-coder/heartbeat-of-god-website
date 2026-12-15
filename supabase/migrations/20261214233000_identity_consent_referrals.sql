begin;

-- A candidate match is never an identity decision. Retain only a fingerprint
-- of the normalized request, not a second copy of the contact details.
create table newcomer_private.intakes (
 person_id uuid primary key references public.congregation_people,
 actor uuid not null references auth.users,
 fingerprint bytea not null,
 kind text not null check (kind in ('first_timer','new_convert')),
 permission boolean not null,
 candidate uuid references public.newcomer_followups,
 reason text check (reason in ('same_phone','same_name_first_visit')),
 decision text check (decision in ('same','different')),
 reviewed_by uuid references auth.users,
 reviewed_at timestamptz,
 check ((candidate is null) = (reason is null)),
 check (candidate is not null or decision is null),
 check ((decision is null) = (reviewed_by is null) and (decision is null) = (reviewed_at is null))
);
create index intake_review_queue on newcomer_private.intakes(candidate) where decision is null and candidate is not null;
alter table newcomer_private.intakes enable row level security;
revoke all on newcomer_private.intakes from public, anon, authenticated;

create function newcomer_private.start_plan(person public.congregation_people, kind text, permission boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 insert into public.newcomer_followups(id,person_id,kind,contact_permission,phone_key,name_key,first_visit,status,created_by)
 values (person.id,person.id,kind,permission,newcomer_private.phone_key(person.phone),
  newcomer_private.name_key(person.full_name),person.first_visit,
  case when permission then 'open' else 'no_permission' end,person.created_by);
 if permission then perform newcomer_private.open_checkpoints(person.id,now()); end if;
 insert into public.newcomer_followup_events(id,followup_id,entry,actor_id)
 values(gen_random_uuid(),person.id,'created',auth.uid());
end $$;
revoke all on function newcomer_private.start_plan(public.congregation_people,text,boolean) from public,anon,authenticated;

create or replace function public.newcomer_intake(
 p_id uuid, p_name text, p_phone text, p_address text, p_social text,
 p_first_visit date, p_school boolean, p_kind text, p_permission boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 person public.congregation_people;
 prior newcomer_private.intakes;
 candidate public.newcomer_followups;
 clean_name text:=trim(coalesce(p_name,'')); clean_phone text:=nullif(trim(p_phone),'');
 clean_address text:=nullif(trim(p_address),''); clean_social text:=nullif(trim(p_social),'');
 key_phone text:=newcomer_private.phone_key(p_phone); key_name text:=newcomer_private.name_key(p_name);
 signature bytea:=sha256(convert_to(jsonb_build_array(clean_name,clean_phone,clean_address,clean_social,
    p_first_visit,p_school,p_kind,p_permission)::text,'UTF8'));
begin
 if auth.uid() is null or coalesce(public.staff_workspace(),'') not in ('pastor','attendance') then
  raise exception 'People intake access required' using errcode='42501';
 end if;
 if p_id is null or length(clean_name) not between 1 and 160 or length(coalesce(clean_phone,'')) > 80
    or p_kind is null or p_kind not in ('first_timer','new_convert') or p_permission is null or p_school is null
    or (p_first_visit is not null and p_first_visit > (now() at time zone 'Africa/Lagos')::date) then
  raise exception 'Check the name, newcomer type and first visit date' using errcode='HB051';
 end if;
 perform pg_advisory_xact_lock(hashtext('newcomer-intake'));
 select * into prior from newcomer_private.intakes where person_id=p_id;
 if found and prior.actor=auth.uid() and prior.fingerprint=signature then
  if prior.candidate is not null then
   return jsonb_build_object('person_id',p_id,'outcome','review');
  end if;
  return newcomer_private.intake_result(p_id);
 end if;
 -- A pre-migration request has no independently verifiable consent receipt.
 if exists(select from public.congregation_people where id=p_id) then
  raise exception 'Check the original intake before changing permission' using errcode='23505';
 end if;
 insert into public.congregation_people(id,full_name,phone,address,social_contact,first_visit,requests_school,created_by)
 values(p_id,clean_name,clean_phone,clean_address,clean_social,p_first_visit,coalesce(p_school,false),auth.uid())
 returning * into person;

 select * into candidate from public.newcomer_followups f
 where (key_phone is not null and f.phone_key=key_phone)
    or (p_first_visit is not null and f.first_visit=p_first_visit and f.name_key=key_name)
 order by f.registered_at,f.id limit 1;
 insert into newcomer_private.intakes(person_id,actor,fingerprint,kind,permission,candidate,reason)
 values(p_id,auth.uid(),signature,p_kind,p_permission,candidate.id,
   case when candidate.id is null then null when candidate.phone_key=key_phone then 'same_phone' else 'same_name_first_visit' end);
 if candidate.id is not null then
  return jsonb_build_object('person_id',p_id,'outcome','review');
 end if;
 perform newcomer_private.start_plan(person,p_kind,p_permission);
 return newcomer_private.intake_result(p_id);
end $$;

create function public.newcomer_match_queue() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if newcomer_private.is_lead() is not true then raise exception 'Restricted' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',i.person_id,'name',p.full_name,
   'original',o.full_name,'reason',i.reason,'visit',p.first_visit,'original_visit',o.first_visit,
   'permission',i.permission) order by p.created_at)
  from newcomer_private.intakes i join public.congregation_people p on p.id=i.person_id
  join public.newcomer_followups f on f.id=i.candidate join public.congregation_people o on o.id=f.person_id
  where i.decision is null),'[]');
end $$;

create function public.newcomer_resolve_match(p_person uuid,p_decision text,p_identity_checked boolean)
returns void language plpgsql security definer set search_path='' as $$
declare item newcomer_private.intakes; person public.congregation_people;
begin
 if newcomer_private.is_lead() is not true or p_identity_checked is not true
    or p_decision is null or p_decision not in ('same','different') then
  raise exception 'Verified review required' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtext('newcomer-intake'));
 select * into item from newcomer_private.intakes where person_id=p_person and candidate is not null for update;
 if not found or item.decision is not null then
  if item.decision=p_decision and item.reviewed_by=auth.uid() then return; end if;
  raise exception 'Refresh the review queue' using errcode='HB052';
 end if;
 select * into strict person from public.congregation_people where id=p_person for update;
 if item.fingerprint<>sha256(convert_to(jsonb_build_array(person.full_name,person.phone,person.address,
  person.social_contact,person.first_visit,person.requests_school,item.kind,item.permission)::text,'UTF8')) then
  raise exception 'Intake details changed. Check permission again' using errcode='HB052';
 end if;
 if p_decision='same' then
  -- No permission or status changes, even after an identity match.
  insert into public.newcomer_registrations(person_id,followup_id,reason,recorded_by)
   values(p_person,item.candidate,item.reason,auth.uid());
  insert into public.newcomer_followup_events(id,followup_id,entry,linked_person,actor_id)
   values(gen_random_uuid(),item.candidate,'duplicate_linked',p_person,auth.uid());
 else
  perform newcomer_private.start_plan(person,item.kind,item.permission);
 end if;
 update newcomer_private.intakes set decision=p_decision,reviewed_by=auth.uid(),reviewed_at=now()
 where person_id=p_person;
end $$;

-- Named recipients only. Consent covers a single destination and recipient.
create table newcomer_private.referrals (
 id uuid primary key,
 followup_id uuid not null references public.newcomer_followups,
 destination text not null check(destination in ('foundation_school','department')),
 recipient uuid not null references auth.users,
 requested_by uuid not null references auth.users,
 request_version integer not null,
 consent_at timestamptz not null default now(),
 resolution text check(resolution in ('accepted','withdrawn')),
 resolved_at timestamptz,
 resolved_by uuid references auth.users,
 check (recipient<>requested_by),
 check ((resolution is null)=(resolved_at is null) and (resolution is null)=(resolved_by is null)),
 check (resolution<>'accepted' or resolved_by=recipient)
);
create unique index one_pending_referral on newcomer_private.referrals(followup_id) where resolution is null;
create index my_pending_referrals on newcomer_private.referrals(recipient) where resolution is null;
alter table newcomer_private.referrals enable row level security;
revoke all on newcomer_private.referrals from public,anon,authenticated;

create function newcomer_private.receivers()
returns table(account uuid,destination text,label text) language sql stable security definer set search_path='' as $$
 select x.account,x.destination,x.label from (
  select t.id as account,'foundation_school'::text as destination,t.full_name as label from public.foundation_teachers t
  union
  select r.leader_id,'department',p.full_name from duty_absence_private.routes r join public.profiles p on p.id=r.leader_id
 ) x join auth.users u on u.id=x.account
 where u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()
 and nullif(trim(x.label),'') is not null
$$;
revoke all on function newcomer_private.receivers() from public,anon,authenticated;

create function public.newcomer_referral_options() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if newcomer_private.is_lead() is not true then raise exception 'Restricted' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(r) order by r.label) from newcomer_private.receivers() r
 where r.account<>auth.uid()),'[]');
end $$;

create function public.newcomer_refer(p_request uuid,p_followup uuid,p_destination text,
 p_recipient uuid,p_version integer,p_permission boolean) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups;
begin
 if newcomer_private.is_lead() is not true or p_permission is not true or p_recipient=auth.uid()
    or not exists(select from newcomer_private.receivers() where account=p_recipient and destination=p_destination)
 then raise exception 'Check recipient and permission' using errcode='42501'; end if;
 select * into plan from public.newcomer_followups where id=p_followup for update;
 if exists(select from newcomer_private.referrals where id=p_request and followup_id=p_followup
   and requested_by=auth.uid() and recipient=p_recipient and destination=p_destination and request_version=p_version)
 then return; end if;
 if plan.version is distinct from p_version or plan.status is distinct from 'next_step'
    or plan.contact_permission is not true or p_request is null
    or exists(select from newcomer_private.referrals where followup_id=p_followup and resolution is null)
 then raise exception 'Refresh before referring' using errcode='HB052'; end if;
 insert into newcomer_private.referrals(id,followup_id,destination,recipient,requested_by,request_version)
 values(p_request,p_followup,p_destination,p_recipient,auth.uid(),p_version);
 update public.newcomer_followups set version=version+1 where id=p_followup;
end $$;

-- A normal next-step completion or an older client must not close a waiting plan.
create function newcomer_private.guard_pending() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from newcomer_private.referrals where followup_id=old.id and resolution is null)
 then raise exception 'Withdraw or accept the pending referral first' using errcode='HB060'; end if;
 return new;
end $$;
revoke all on function newcomer_private.guard_pending() from public,anon,authenticated;
create trigger keep_referral_open before update of status on public.newcomer_followups
 for each row when(old.status is distinct from new.status) execute function newcomer_private.guard_pending();

create function public.newcomer_referrals(p_outgoing boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or (p_outgoing and newcomer_private.is_lead() is not true)
 then raise exception 'Restricted' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'plan',r.followup_id,'name',p.full_name,
    'destination',r.destination,'receiver',case when p_outgoing then coalesce(a.label,'Unavailable') end)
    order by r.consent_at)
   from newcomer_private.referrals r join public.newcomer_followups f on f.id=r.followup_id
   join public.congregation_people p on p.id=f.person_id
   left join newcomer_private.receivers() a on a.account=r.recipient and a.destination=r.destination
   where r.resolution is null and f.contact_permission and (p_outgoing or (r.recipient=auth.uid() and a.account is not null))),'[]');
end $$;

create function public.newcomer_answer_referral(p_request uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
declare item newcomer_private.referrals; plan public.newcomer_followups;
begin
 select * into plan from public.newcomer_followups where id=(select followup_id from newcomer_private.referrals where id=p_request)
 for update;
 select * into item from newcomer_private.referrals where id=p_request for update;
 if not found or auth.uid() is null or p_action is null or p_action not in ('accepted','withdrawn')
   or (p_action='withdrawn' and newcomer_private.is_lead() is not true)
   or (p_action='accepted' and (item.recipient<>auth.uid() or not exists(
    select from newcomer_private.receivers() where account=auth.uid() and destination=item.destination)))
 then raise exception 'Restricted' using errcode='42501'; end if;
 if item.resolution=p_action and item.resolved_by=auth.uid() then return; end if;
 if item.resolution is not null or plan.status<>'next_step' or plan.contact_permission is not true
 then raise exception 'Refresh the referral list' using errcode='HB052'; end if;
 update newcomer_private.referrals set resolution=p_action,resolved_by=auth.uid(),resolved_at=now() where id=p_request;
 if p_action='accepted' then
  update public.newcomer_followups set status='handed_on',handoff_reason=item.destination,closed_at=now(),
    next_action=null,next_detail=null,next_due_at=null,next_set_by=null,next_set_at=null,version=version+1 where id=plan.id;
  insert into public.newcomer_followup_events(id,followup_id,entry,handoff_reason,actor_id,occurred_at)
   values(gen_random_uuid(),plan.id,'handed_on',item.destination,auth.uid(),clock_timestamp());
 else
  update public.newcomer_followups set version=version+1 where id=plan.id;
 end if;
end $$;

revoke all on function public.newcomer_match_queue(),public.newcomer_resolve_match(uuid,text,boolean),
 public.newcomer_referral_options(),public.newcomer_refer(uuid,uuid,text,uuid,integer,boolean),
 public.newcomer_referrals(boolean),public.newcomer_answer_referral(uuid,text) from public,anon;
grant execute on function public.newcomer_match_queue(),public.newcomer_resolve_match(uuid,text,boolean),
 public.newcomer_referral_options(),public.newcomer_refer(uuid,uuid,text,uuid,integer,boolean),
 public.newcomer_referrals(boolean),public.newcomer_answer_referral(uuid,text) to authenticated;

-- Old clients can still close non-referral outcomes, but cannot sign for another team.
create or replace function public.newcomer_hand_on(p_request uuid, p_followup uuid, p_reason text, p_note text, p_version integer) returns void
language plpgsql security definer set search_path='' as $$
declare plan public.newcomer_followups; clean_note text := nullif(trim(p_note),'');
begin
 if newcomer_private.is_lead() is not true then raise exception 'Follow-Up Lead access required' using errcode='42501'; end if;
 if exists(select 1 from public.newcomer_followup_events where id = p_request and followup_id = p_followup
   and entry = 'handed_on' and handoff_reason = p_reason and note is not distinct from clean_note and actor_id = auth.uid()) then return; end if;
 if p_request is null or exists(select 1 from public.newcomer_followup_events where id = p_request) then
  raise exception 'Request identifier already used' using errcode='23505';
 end if;
 if p_reason is null or p_reason not in ('settled_member','not_continuing')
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

-- Preserve historical visitor records and their outcome logs. Route new
-- registrations through intake instead of the old single-reminder form.
create function newcomer_private.require_intake() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.kind='visitor' then raise exception 'Use newcomer intake' using errcode='HB061'; end if;
 return new;
end $$;
revoke all on function newcomer_private.require_intake() from public,anon,authenticated;
create trigger visitor_intake_only before insert on public.ministry_followup_requests
 for each row execute function newcomer_private.require_intake();

-- Historical observations were not explicitly cleared for learner sharing.
alter table public.training_observations add column learner_visible boolean not null default false;
alter policy observation_read on public.training_observations using (
 exists(select from public.training_placements p where p.id=placement_id
   and (learner_visible or training_private.is_lead_pastor() or p.mentor_id=auth.uid() or p.supervisor_id=auth.uid()))
);
alter policy formation_review_read on public.training_formation_reviews using (training_private.is_lead_pastor());
-- Narrow confidential reads and updates even if the bootstrap re-creates its staff policy.
create policy restricted_inquiry_read on public.inquiries as restrictive for select to authenticated
 using (confidential is false or training_private.is_lead_pastor());
create policy restricted_inquiry_update on public.inquiries as restrictive for update to authenticated
 using (confidential is false or training_private.is_lead_pastor())
 with check (confidential is false or training_private.is_lead_pastor());

-- Prayer reports have a yes/no handoff indicator. Do not expose legacy free
-- text in this report or collect new private details here.
create or replace function department_report_private.read(p_service uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); lead boolean:=preparation_private.lead(); pastor boolean:=false;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_service is not null then
  pastor:=duty_absence_private.is_duty_pastor(p_service);
  if not (lead or pastor) then raise exception 'Duty pastor access required' using errcode='42501'; end if;
 end if;
 return jsonb_build_object('lead',lead,'catalog',department_report_private.catalog(),
 'reports',coalesce((select jsonb_agg(jsonb_build_object('service',r.service_id,
   'title',s.title,'date',s.service_date,'time',s.service_time,'department',r.department,
   'reporter',coalesce(preparation_private.person(r.reporter_id),'Assigned reporter'),
   'submitted',r.submitted_at,'answers',case when r.department='prayer' then r.answers-'notes' else r.answers end,
   'available',(s.service_date+s.service_time) at time zone 'Africa/Lagos'<=now())
   order by s.service_date desc,s.service_time desc,r.department)
   from department_report_private.reports r join public.pulse_services s on s.id=r.service_id
   where case when p_service is null then r.reporter_id=actor else r.service_id=p_service end),'[]'));
end $$;
create or replace function department_report_private.write(p_service uuid,p_department text,p_action text,p_email text,p_answers jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); template jsonb; service public.pulse_services; report department_report_private.reports;
 recipient uuid; quantity text;
begin
 if actor is null or (p_action in ('assign','remove') and not preparation_private.lead()) then
  raise exception 'Lead Pastor access required' using errcode='42501';
 end if;
 select value into template from jsonb_array_elements(department_report_private.catalog()) where value->>'id'=p_department;
 if template is null or p_action is null or p_action not in ('assign','remove','submit') then raise exception 'Choose a reporting department'; end if;
 select * into service from public.pulse_services where id=p_service;
 if not found then raise exception 'Choose an existing service'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_service::text||':'||p_department,0));
 select * into report from department_report_private.reports where service_id=p_service and department=p_department for update;
 if p_action='assign' then
  recipient:=preparation_private.account(p_email);
  if exists(select 1 from auth.users where id=recipient and banned_until>now()) then raise exception 'Choose a currently active login'; end if;
  if report.submitted_at is not null then raise exception 'This department has already submitted'; end if;
  insert into department_report_private.reports(service_id,department,reporter_id,assigned_by) values(p_service,p_department,recipient,actor)
   on conflict(service_id,department) do update set reporter_id=excluded.reporter_id,assigned_by=actor,assigned_at=now();
 elsif p_action='remove' then
  if report.submitted_at is not null then raise exception 'A submitted report stays in service history'; end if;
  delete from department_report_private.reports where service_id=p_service and department=p_department;
 else
  if report.reporter_id is distinct from actor then raise exception 'Report assignment required' using errcode='42501'; end if;
  if (service.service_date+service.service_time) at time zone 'Africa/Lagos'>now() then raise exception 'Submit once the service has started'; end if;
  if p_department='prayer' and p_answers ? 'notes' then raise exception 'Use only the referral indicator'; end if;
  if p_answers is null or jsonb_typeof(p_answers)<>'object' or octet_length(p_answers::text)>2500
   or p_answers-array['check','count','extra','notes']<>'{}'::jsonb
   or jsonb_typeof(p_answers->'check') is distinct from 'boolean'
   or (p_answers ? 'notes' and (jsonb_typeof(p_answers->'notes')<>'string' or length(p_answers->>'notes')>400))
   or (p_answers ? 'extra' and (not template ? 'extra' or jsonb_typeof(p_answers->'extra')<>'boolean')) then
   raise exception 'Check the answers and keep notes under 400 characters';
  end if;
  quantity:=p_answers->>'count';
  if p_answers ? 'count' and (not template ? 'count' or jsonb_typeof(p_answers->'count')<>'number'
     or quantity !~ '^[0-9]{1,6}$') then raise exception 'Enter a whole number between 0 and 999999'; end if;
  if report.submitted_at is not null then
   if report.answers=p_answers then return; end if;
   raise exception 'This report has already been submitted';
  end if;
  update department_report_private.reports set answers=p_answers,submitted_at=now()
   where service_id=p_service and department=p_department;
 end if;
end $$;
commit;
