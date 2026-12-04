-- Explicitly run only after the hosted rollout is approved.
-- Provision site_care_function_url and site_care_secret in Vault first.
-- The shared secret must also be configured as HBG_SITE_CARE_SECRET on the function.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create function site_care_private.invoke_worker() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text; secret text;
begin
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='site_care_function_url';
 select decrypted_secret into secret from vault.decrypted_secrets where name='site_care_secret';
 if endpoint is null or endpoint !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/hbg-site-care$' or secret is null or length(secret)<32 then
   raise exception 'Site-care scheduler configuration required';
 end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-site-care-secret',secret),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $$;
revoke all on function site_care_private.invoke_worker() from public,anon,authenticated;
select cron.schedule('hbg-site-care-hosted','*/5 * * * *','select site_care_private.invoke_worker();');
-- Prepared paused: activation is a separate, observable step.
select cron.alter_job(jobid, active := false) from cron.job where jobname='hbg-site-care-hosted';
commit;
