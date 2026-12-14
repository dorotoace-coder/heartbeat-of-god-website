-- Install only during the approved hosted rollout, after pg_net and Vault setup.
begin;
create table site_care_private.watchdog_delivery (
 id bigint generated always as identity primary key,
 request_id bigint not null,
 kind text not null,
 created_at timestamptz not null default now(),
 result text not null default 'pending' check(result in ('pending','sent','failed','uncertain'))
);
alter table site_care_private.watchdog_delivery enable row level security;
revoke all on site_care_private.watchdog_delivery from public,anon,authenticated;
alter table site_care_private.state add column heartbeat_incident boolean not null default false;
create function site_care_private.watchdog() returns void
language plpgsql security definer set search_path='' as $$
declare snapshot site_care_private.state; stale boolean; message text; token text; chat text; alerts text; queued_id bigint;
begin
 -- One watchdog instance at a time. This runs independently of the Edge Function.
 if not pg_try_advisory_xact_lock(hashtext('hbg-site-care-watchdog')) then return; end if;
 update site_care_private.watchdog_delivery d set result=case when r.status_code=200 and r.content ~ '"ok"[[:space:]]*:[[:space:]]*true'  then 'sent' else 'failed' end
 from net._http_response r where d.request_id=r.id and d.result='pending';
 update site_care_private.watchdog_delivery set result='uncertain' where result='pending' and created_at<now()-interval '5 minutes';
 delete from site_care_private.watchdog_delivery where created_at<now()-interval '90 days';
 select * into snapshot from site_care_private.state where id for update;
 if snapshot.last_finished_at is null then return; end if;
 stale=snapshot.last_finished_at<now()-interval '15 minutes';
 if stale and (not snapshot.heartbeat_incident or not exists(select 1 from site_care_private.watchdog_delivery where kind='missing' and created_at>now()-interval '3 hours')) then
   message='HBG site care: the hosted monitor has not completed a check for at least 15 minutes. Review the cloud schedule and function. The website status is currently unknown.';
 elsif not stale and snapshot.heartbeat_incident then
   message='HBG site care: hosted monitoring heartbeat has recovered.';
 else return;
 end if;
 select decrypted_secret into alerts from vault.decrypted_secrets where name='site_care_alerts_enabled';
 if coalesce(alerts,'0')<>'1' then return; end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='site_care_telegram_token';
 select decrypted_secret into chat from vault.decrypted_secrets where name='site_care_telegram_chat';
 if token is null or token !~ '^[0-9]+:[A-Za-z0-9_-]+$' or chat is null or chat !~ '^-?[0-9]+$' then raise exception 'Watchdog alert configuration required'; end if;
 select net.http_post(url:='https://api.telegram.org/bot'||token||'/sendMessage',headers:=jsonb_build_object('Content-Type','application/json'),
 body:=jsonb_build_object('chat_id',chat,'text',message,'disable_web_page_preview',true),timeout_milliseconds:=10000) into queued_id;
 insert into site_care_private.watchdog_delivery(request_id,kind) values(queued_id,case when stale then 'missing' else 'recovered' end);
 update site_care_private.state set heartbeat_incident=stale where id;
end $$;
revoke all on function site_care_private.watchdog() from public,anon,authenticated;
select cron.schedule('hbg-site-care-watchdog','2-59/5 * * * *','select site_care_private.watchdog();');
select cron.alter_job(jobid, active := false) from cron.job where jobname='hbg-site-care-watchdog';
commit;
