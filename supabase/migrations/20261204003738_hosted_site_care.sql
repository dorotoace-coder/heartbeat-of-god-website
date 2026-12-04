begin;
create schema site_care_private;
revoke all on schema site_care_private from public,anon,authenticated;
create table site_care_private.runs (
 slot bigint primary key,
 claim uuid not null,
 started_at timestamptz not null default now(),
 finished_at timestamptz,
 healthy boolean,
 checks jsonb,
 review jsonb
);
create table site_care_private.state (
 id boolean primary key default true check(id),
 failures integer not null default 0,
 incident boolean not null default false,
 last_slot bigint,
 last_finished_at timestamptz
);
insert into site_care_private.state(id) values(true);
create table site_care_private.notices (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('outage','recovery','daily')),
 period text not null,
 message text not null,
 created_at timestamptz not null default now(),
 claim uuid,
 status text not null default 'queued' check(status in ('queued','claimed','sent','failed','cancelled')),
 finished_at timestamptz,
 unique(kind,period)
);
revoke all on all tables in schema site_care_private from public,anon,authenticated;

create function public.site_care_begin() returns jsonb
language plpgsql security definer set search_path='' as $$
declare s bigint=floor(extract(epoch from now())/300); token uuid=gen_random_uuid();
begin
 insert into site_care_private.runs(slot,claim) values(s,token) on conflict do nothing;
 if not found then return jsonb_build_object('duplicate',true); end if;
 delete from site_care_private.runs where started_at < now()-interval '30 days';
 delete from site_care_private.notices where created_at < now()-interval '90 days' and status<>'claimed';
 return jsonb_build_object('slot',s,'claim',token);
end $$;

create function public.site_care_complete(p_slot bigint,p_claim uuid,p_checks jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare snapshot site_care_private.state; good boolean; review_counts jsonb; day text;
begin
 if p_checks is null or jsonb_typeof(p_checks)<>'object' or (select count(*) from jsonb_object_keys(p_checks))<>4
   or not(p_checks ?& array['home','login','programs','events_api']) then raise exception 'Four allowlisted checks required'; end if;
 if exists(select 1 from jsonb_each(p_checks) where jsonb_typeof(value)<>'boolean') then raise exception 'Boolean checks required'; end if;
 perform 1 from site_care_private.runs where slot=p_slot and claim=p_claim and finished_at is null for update;
 if not found then raise exception 'Run unavailable'; end if;
 select * into snapshot from site_care_private.state where id for update;
 if snapshot.last_slot is not null and p_slot <= snapshot.last_slot then raise exception 'Older run cannot change status'; end if;
 select bool_and(value='true'::jsonb) into good from jsonb_each(p_checks);
 review_counts=public.site_care_summary();
 update site_care_private.runs set finished_at=now(),healthy=good,checks=p_checks,review=review_counts where slot=p_slot;
 if good then
   update site_care_private.notices set status='cancelled',finished_at=now() where kind='outage' and status='queued';
   if snapshot.incident then
     insert into site_care_private.notices(kind,period,message) values('recovery',p_slot::text,'HBG site care: public page checks have recovered. No account or member data is included.') on conflict do nothing;
   end if;
   update site_care_private.state set failures=0,incident=false,last_slot=p_slot,last_finished_at=now() where id;
 else
   -- Two adjacent failing slots reduce false alarms. A gap starts a new sequence.
   snapshot.failures=case when snapshot.last_slot=p_slot-1 then snapshot.failures+1 else 1 end;
   update site_care_private.notices set status='cancelled',finished_at=now() where kind='recovery' and status='queued';
   if snapshot.failures>=2 and not snapshot.incident then
     insert into site_care_private.notices(kind,period,message) values('outage',p_slot::text,'HBG site care: public page checks failed on two consecutive runs. Please review the website and hosted function logs. No automated access or content changes were made.') on conflict do nothing;
   end if;
   update site_care_private.state set failures=snapshot.failures,incident=snapshot.incident or snapshot.failures>=2,last_slot=p_slot,last_finished_at=now() where id;
 end if;
 day=to_char(now() at time zone 'Africa/Lagos','YYYY-MM-DD');
 if extract(hour from now() at time zone 'Africa/Lagos')>=9 then
   insert into site_care_private.notices(kind,period,message) values('daily',day,
     'HBG site care daily: latest public checks '||case when good then 'healthy' else 'need review' end||
     '. Missing event finishes: '||(review_counts->>'missing_finish')||'. Completed events without recap: '||(review_counts->>'past_without_recap')||'.') on conflict do nothing;
 end if;
 return jsonb_build_object('healthy',good,'review',review_counts);
end $$;

create function public.site_care_claim_notice() returns jsonb
language plpgsql security definer set search_path='' as $$
declare item site_care_private.notices; token uuid=gen_random_uuid();
begin
 select * into item from site_care_private.notices where status='queued' and created_at>now()-interval '1 day' order by created_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 update site_care_private.notices set status='claimed',claim=token where id=item.id;
 return jsonb_build_object('id',item.id,'claim',token,'message',item.message);
end $$;
create function public.site_care_finish_notice(p_id uuid,p_claim uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','failed','cancelled') then raise exception 'Invalid result'; end if;
 update site_care_private.notices set status=p_status,finished_at=now() where id=p_id and claim=p_claim and status='claimed';
 if not found then raise exception 'Notice unavailable'; end if;
end $$;
create function public.site_care_cloud_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('last_finished_at',last_finished_at,'heartbeat_stale',last_finished_at is null or last_finished_at<now()-interval '15 minutes',
 'incident',incident,'failures',failures,'queued_notices',(select count(*) from site_care_private.notices where status='queued'),
 'failed_or_uncertain',(select count(*) from site_care_private.notices where status in ('claimed','failed'))) from site_care_private.state where id
$$;
revoke all on function public.site_care_begin(), public.site_care_complete(bigint,uuid,jsonb),public.site_care_claim_notice(),public.site_care_finish_notice(uuid,uuid,text),public.site_care_cloud_status() from public,anon,authenticated;
grant execute on function public.site_care_begin(),public.site_care_complete(bigint,uuid,jsonb),public.site_care_claim_notice(),public.site_care_finish_notice(uuid,uuid,text) to service_role;
grant execute on function public.site_care_cloud_status() to service_role,hbg_ops_mailer;
-- No extensions, secrets, outbound requests or schedules are activated here.
commit;
