reset role;
insert into public.events(name,event_date,event_ends_at,registration_closes_at,recap_url)
 values('Fictional gathering','2027-01-01T08:00Z','2027-01-01T11:00Z','2027-01-01T09:00Z','/media');
select public.test_assert((select end_date is null from public.events where name='Fictional gathering'),'finish does not change recurrence cutoff');
select public.test_error($q$insert into public.events(name,event_date,event_ends_at) values('Invalid','2027-01-01T08:00Z','2027-01-01T07:00Z')$q$,'event_finish_after_start');
select public.test_error($q$insert into public.events(name,event_date,event_ends_at,registration_closes_at) values('Invalid','2027-01-01T08:00Z','2027-01-01T11:00Z','2027-01-01T12:00Z')$q$,'event_registration_before_finish');
select public.test_error($q$insert into public.events(name,recap_url) values('Invalid','javascript:alert(1)')$q$,'event_recap_safe_url');

select public.test_assert(not has_function_privilege('authenticated','public.site_care_summary()','execute'),'ordinary users cannot run operator summary');
set role hbg_ops_mailer;
select public.test_assert(public.site_care_summary() ? 'missing_finish','coordinator receives counts only');
reset role;
