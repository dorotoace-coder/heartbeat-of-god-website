begin;

-- An enrolment, teaching assignment or operational department establishes scope.
create function training_private.assigned_module(p_module text) returns boolean
language sql stable security invoker set search_path='' as $$
  select auth.uid() is not null and (
    exists(select 1 from public.training_enrolments e where e.module_id=p_module and
      (training_private.owns(e.learner_id) or e.reviewer_id=auth.uid()))
    or case p_module
      when 'media' then public.staff_workspace()='media'
      when 'treasury' then exists(select 1 from public.treasury_portal_access where user_id=auth.uid())
      when 'foundation' then public.staff_workspace()='school'
      when 'evangelism' then public.staff_workspace()='evangelism'
      when 'follow-up' then public.staff_workspace()='evangelism'
      when 'ministers' then exists(select 1 from public.pastorate_assignments where user_id=auth.uid() and active)
      else false end
  )
$$;
revoke all on function training_private.assigned_module(text) from public,anon;
grant execute on function training_private.assigned_module(text) to authenticated;

-- Retain pastoral curriculum review and explicitly appointed editors. Operational
-- Treasury help and financial tools separately require a real Treasury seat.
alter policy training_library_read on public.training_modules using
  (training_private.can_edit(id) or (status='published' and training_private.assigned_module(id)));

create or replace function public.training_access() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if auth.uid() is null or current_user='anon' then return jsonb_build_object('allowed',false,'pastor',false); end if;
  return jsonb_build_object('allowed',training_private.can_read() or public.staff_workspace() is not null
      or exists(select 1 from public.pastorate_assignments where user_id=auth.uid() and active),
      'pastor',training_private.is_pastor());
end $$;

create function training_private.help_allowed(topic text) returns boolean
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
    when topic='intake' then public.staff_workspace() in ('pastor','attendance')
    when topic in ('overview','departments','program-contacts','person-links','live','events','inquiries','dailyword','prayerwall','worker-checkin') then training_private.is_pastor()
    else false end
$$;
revoke all on function training_private.help_allowed(text) from public,anon;
grant execute on function training_private.help_allowed(text) to authenticated;

create table public.pulse_help_guides (
  id text primary key, guide jsonb not null check (guide->>'id'=id and jsonb_typeof(guide->'steps')='array')
);
alter table public.pulse_help_guides enable row level security;
revoke all on public.pulse_help_guides from public,anon,authenticated;
grant select on public.pulse_help_guides to authenticated;
grant select,insert,update on public.pulse_help_guides to service_role;
create policy assigned_guides on public.pulse_help_guides for select to authenticated
using (training_private.help_allowed(id));

insert into storage.buckets(id,name,public) values ('pulse-help','pulse-help',false);
create policy assigned_help_files on storage.objects for select to authenticated using
  (bucket_id='pulse-help' and training_private.help_allowed(split_part(name,'/',1)));
commit;
