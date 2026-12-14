-- Additional drift from old bootstrap runs and over-broad grants.
create policy "Public read access for sermons" on public.sermons for select using (true);
grant all on public.events, public.sermons, public.feed_the_future_reports to anon, authenticated;
grant usage on schema site_care_private, workspace_private, training_private to anon;
grant create on schema workspace_private, training_private to authenticated;
grant select on workspace_private.selection, workspace_private.lead_pastors,
  workspace_private.service_events, training_private.record_requests, training_private.mail_queue,
  site_care_private.runs, site_care_private.state, site_care_private.notices to anon, authenticated;
grant execute on function public.treasury_has_role(uuid, public.treasury_role[]),
  public.treasury_has_role_text(text, public.treasury_role[]) to anon;
alter function public.prayer_wall_pray(uuid) set search_path = public;
alter table site_care_private.watchdog_delivery disable row level security;
grant select on site_care_private.watchdog_delivery to anon, authenticated;
grant execute on function public.treasury_pay_expense(uuid,text,text) to anon;
grant execute on function public.treasury_expense_before_insert() to authenticated;
grant execute on function public.mta_registration_composite_exists(text,text) to public;
