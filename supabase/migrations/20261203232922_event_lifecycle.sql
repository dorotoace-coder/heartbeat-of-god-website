begin;
-- end_date remains the existing recurrence cutoff; never reinterpret it.
alter table public.events
 add column event_ends_at timestamptz,
 add column registration_closes_at timestamptz,
 add column recap_url text;
alter table public.events add constraint event_finish_after_start
 check(event_ends_at is null or event_ends_at > event_date);
alter table public.events add constraint event_registration_before_finish
 check(registration_closes_at is null or registration_closes_at <= coalesce(event_ends_at,event_date));
alter table public.events add constraint event_recap_safe_url
 check(recap_url is null or recap_url ~ '^https://' or (recap_url ~ '^/[^/]' and recap_url !~ E'[\\\\\\r\\n]'));
-- Counts-only monitoring; the coordinator cannot read event records or change dates.
create function public.site_care_summary() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'missing_finish',count(*) filter(where coalesce(recurrence,'one-time')='one-time' and event_ends_at is null),
  'past_without_recap',count(*) filter(where coalesce(recurrence,'one-time')='one-time' and coalesce(event_ends_at,event_date)<=now() and recap_url is null),
  'current_or_upcoming',count(*) filter(where coalesce(event_ends_at,event_date)>now()),
  'checked_at',now()) from public.events
$$;
revoke all on function public.site_care_summary() from public,anon,authenticated;
grant execute on function public.site_care_summary() to hbg_ops_mailer,service_role;
commit;
