begin;
create schema if not exists workspace_private;
revoke all on schema workspace_private from public,anon;
grant usage on schema workspace_private to authenticated;

create table workspace_private.selection (
 user_id uuid primary key references auth.users on delete cascade,
 workspace text not null check(workspace in ('media','attendance','treasury','school','evangelism'))
);
revoke all on workspace_private.selection from public,anon,authenticated;

create function public.staff_workspaces() returns text[]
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
     union all select 'evangelism' from public.outreach_workers where user_id=auth.uid()
   ) roles order by department) end
$$;
revoke all on function public.staff_workspaces() from public,anon;
grant execute on function public.staff_workspaces() to authenticated;

create or replace function public.staff_workspace() returns text
language sql stable security definer set search_path='' as $$
 select coalesce(
  (select s.workspace from workspace_private.selection s where s.user_id=auth.uid()
    and s.workspace=any(public.staff_workspaces())),
  (public.staff_workspaces())[1])
$$;

create function public.choose_staff_workspace(p_workspace text) returns text
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(p_workspace=any(public.staff_workspaces()),false) then
   raise exception 'This department is not assigned to your account' using errcode='42501';
 end if;
 if p_workspace<>'pastor' then
   insert into workspace_private.selection(user_id,workspace) values(auth.uid(),p_workspace)
   on conflict(user_id) do update set workspace=excluded.workspace;
 end if;
 return public.staff_workspace();
end $$;
revoke all on function public.choose_staff_workspace(text) from public,anon;
grant execute on function public.choose_staff_workspace(text) to authenticated;

-- Seed only the existing pastoral office holder. General administrators keep their
-- operational workspace without inheriting this approval authority.
create table workspace_private.lead_pastors(user_id uuid primary key references auth.users on delete cascade);
revoke all on workspace_private.lead_pastors from public,anon,authenticated;
insert into workspace_private.lead_pastors select user_id from public.treasury_portal_access where office='pastor';
create or replace function training_private.is_lead_pastor() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from workspace_private.lead_pastors where user_id=auth.uid())
$$;
create or replace function training_private.training_publish(p_id text,p_revision integer,p_action text)
returns void language plpgsql security definer set search_path='' as $$
declare m public.training_modules; n integer;
begin
 if not training_private.can_edit(p_id) then raise exception 'Editor access required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext('training:'||p_id));
 select * into strict m from public.training_modules where id=p_id and revision=p_revision for update;
 if p_action='submit' and m.status='draft' then
   update public.training_modules set status='in_review',updated_at=clock_timestamp() where id=p_id and revision=p_revision;
 elsif p_action='publish' and training_private.is_lead_pastor() and m.status='in_review' then
   if not training_private.validate_content(m.content) then raise exception 'Complete all teaching, role, scripture, scripts, drills, checklists, quiz and testimony fields before publishing'; end if;
   if jsonb_array_length(coalesce(m.content->'scripts','[]'))<5 or jsonb_array_length(coalesce(m.content->'quiz','[]'))<>3
      or jsonb_array_length(coalesce(m.content->'drills','[]'))<1 then raise exception 'Complete scripts, drills and three quiz questions before publishing'; end if;
   for n in 0..2 loop
     if jsonb_typeof(m.content->'quiz'->n->'correctIndex') is distinct from 'number'
       or (m.content->'quiz'->n->>'correctIndex')::integer<0
       or (m.content->'quiz'->n->>'correctIndex')::integer>=jsonb_array_length(m.content->'quiz'->n->'options') then raise exception 'Invalid quiz answer key'; end if;
   end loop;
   update public.training_modules set status='archived' where id=p_id and status='published';
   update public.training_modules set status='published',published_by=auth.uid(),published_at=now(),updated_at=clock_timestamp() where id=p_id and revision=p_revision;
 else raise exception 'This transition is unavailable or requires pastoral approval' using errcode='42501'; end if;
 insert into public.training_audit(action,module_id,revision) values(p_action,p_id,p_revision);
end $$;


-- Curriculum publication and readiness reviews are approval decisions.
create or replace function public.training_publish(p_id text,p_revision integer,p_action text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if current_user='anon' or auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_action='publish' and not training_private.is_lead_pastor() then
   raise exception 'Lead Pastor approval required' using errcode='42501';
 end if;
 perform training_private.training_publish(p_id,p_revision,p_action);
end $$;
alter policy formation_review_create on public.training_formation_reviews
with check(training_private.is_lead_pastor() and created_by=auth.uid());
commit;
