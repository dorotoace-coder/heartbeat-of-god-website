begin;

-- Keep the owner-executed RPCs working. No direct client access to these
-- tables, even if a later grant accidentally restores table privileges.
alter table workspace_private.selection enable row level security;
alter table workspace_private.lead_pastors enable row level security;
alter table workspace_private.service_events enable row level security;
alter table training_private.record_requests enable row level security;
alter table training_private.mail_queue enable row level security;
alter table site_care_private.runs enable row level security;
alter table site_care_private.state enable row level security;
alter table site_care_private.notices enable row level security;

-- The independent watchdog was installed separately on hosted projects.
-- No scheduler, alerts or optional feature is installed by this migration.
do $$
begin
  if to_regclass('site_care_private.watchdog_delivery') is not null then
    alter table site_care_private.watchdog_delivery enable row level security;
    revoke all on site_care_private.watchdog_delivery from public, anon, authenticated;
  end if;
end $$;

revoke all on schema site_care_private from public, anon, authenticated;
revoke all on schema workspace_private, training_private from public, anon, authenticated;
grant usage on schema workspace_private, training_private to authenticated;
revoke all on workspace_private.selection, workspace_private.lead_pastors,
  workspace_private.service_events, training_private.record_requests, training_private.mail_queue,
  site_care_private.runs, site_care_private.state, site_care_private.notices
  from public, anon, authenticated;

-- The older Attendance picker runs as the caller. Only submitters need
-- direct reads. The shared picker checks its callers in a definer RPC.
grant select on workspace_private.service_events to authenticated;
create policy attendance_calendar_mapping on workspace_private.service_events
  for select to authenticated using (
    (select exists (select from public.service_attendance_access
                    where user_id = auth.uid() and can_submit))
  );

revoke execute on function public.treasury_has_role(uuid, public.treasury_role[]),
  public.treasury_has_role_text(text, public.treasury_role[]) from public, anon, authenticated;
grant execute on function public.treasury_has_role(uuid, public.treasury_role[]),
  public.treasury_has_role_text(text, public.treasury_role[]) to authenticated;

-- Exact optional signatures only. Keep the registration lookup and prayer
-- counter available to their existing callers. Never replace business logic.
do $$
declare
  signature text;
begin
  if to_regprocedure('public.prayer_wall_pray(uuid)') is not null then
    alter function public.prayer_wall_pray(uuid) set search_path = '';
    revoke execute on function public.prayer_wall_pray(uuid) from public;
  end if;
  if to_regprocedure('public.mta_registration_composite_exists(text,text)') is not null then
    alter function public.mta_registration_composite_exists(text,text) set search_path = '';
    revoke execute on function public.mta_registration_composite_exists(text,text) from public;
  end if;

  foreach signature in array array[
    'public.treasury_decide_expense(uuid,boolean,text)',
    'public.treasury_pay_expense(uuid,text,text)',
    'public.treasury_reverse_income(uuid,text)',
    'public.treasury_void_expense(uuid,text)',
    'public.treasury_expense_before_insert()'
  ] loop
    if to_regprocedure(signature) is not null then
      execute format('alter function %s set search_path = %L', signature, '');
      execute format('revoke execute on function %s from public, anon', signature);
    end if;
  end loop;
  if to_regprocedure('public.treasury_expense_before_insert()') is not null then
    revoke execute on function public.treasury_expense_before_insert() from authenticated;
  end if;
end $$;

-- Historical table-wide grants override column grants. Retain the existing
-- RLS gates and the fields used by the recording editor.
drop policy if exists "Public read access for sermons" on public.sermons;
revoke all on public.sermons, public.events, public.feed_the_future_reports
  from public, anon, authenticated;
grant select on public.sermons, public.events, public.feed_the_future_reports to anon, authenticated;
grant insert, update, delete on public.events, public.feed_the_future_reports to authenticated;
grant delete,
  insert (title, preacher, date_preached, duration, thumbnail_url, youtube_url, video_url,
          category, description, publication_status, pulse_service_id),
  update (title, preacher, date_preached, duration, thumbnail_url, youtube_url, video_url,
          category, description, publication_status, pulse_service_id)
  on public.sermons to authenticated;

commit;
