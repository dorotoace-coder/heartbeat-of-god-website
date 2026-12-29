-- Apply only after whatsapp_drafts.sql. Initial state has no participant or SMS permit.
begin;
create table wa_private.production_pilot (
 slot boolean primary key default true check (slot),
 person uuid unique not null references auth.users(id) on delete cascade,
 phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
 enabled boolean not null default false,
 sms_approved_until timestamptz,
 sms_used_at timestamptz
);
alter table wa_private.production_pilot enable row level security;
revoke all on wa_private.production_pilot from public,anon,authenticated,service_role;

create function public.wa_production_pilot()
returns table(sms_ready boolean, challenge_last_four text)
language sql stable security definer set search_path='' as $$
 select coalesce(p.sms_approved_until>now() and p.sms_used_at is null,false),
   case when c.provider_sid is not null and c.started_at>now()-interval '10 minutes' and c.checks<5
        then right(c.phone,4) end
 from wa_private.production_pilot p
 left join wa_private.phone_challenges c on c.person=p.person and c.phone=p.phone
 where p.person=auth.uid() and p.enabled
$$;

create function public.wa_pilot_allows(p_person uuid,p_phone text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from wa_private.production_pilot p
   where p.person=p_person and p.phone=p_phone and p.enabled)
$$;

-- Consume the permit before an external request. Provider errors do not restore it.
create function public.wa_reserve_pilot_sms(p_person uuid,p_phone text)
returns timestamptz language sql security definer set search_path='' as $$
 with claim as (
  update wa_private.production_pilot p set sms_used_at=clock_timestamp()
   where p.person=p_person and p.phone=p_phone and p.enabled
     and p.sms_used_at is null and p.sms_approved_until>clock_timestamp()
   returning p.person,p.phone
 )
 insert into wa_private.phone_challenges as c(person,phone) select person,phone from claim
 on conflict(person) do update set phone=excluded.phone,started_at=excluded.started_at,provider_sid=null,checks=0
 returning started_at
$$;

revoke all on function public.wa_production_pilot() from public,anon;
grant execute on function public.wa_production_pilot() to authenticated;
revoke all on function public.wa_pilot_allows(uuid,text),public.wa_reserve_pilot_sms(uuid,text)
 from public,anon,authenticated;
grant execute on function public.wa_pilot_allows(uuid,text),public.wa_reserve_pilot_sms(uuid,text) to service_role;

alter function public.wa_preference(text,boolean,bigint,uuid,timestamptz) set schema wa_private;
revoke all on function wa_private.wa_preference(text,boolean,bigint,uuid,timestamptz)
 from public,anon,authenticated;
create function public.wa_preference(p_purpose text,p_grant boolean,p_revision bigint,p_actor uuid,p_verified_at timestamptz)
returns bigint language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from wa_private.production_pilot p where p.person=auth.uid()
   and (p.enabled or p_grant is false)) then
   raise exception 'Pilot account required' using errcode='42501';
 end if;
 if p_grant is true and not exists(select from wa_private.production_pilot p
   join wa_private.verified_phones v on v.person=p.person and v.phone=p.phone
   where p.person=auth.uid() and p.enabled) then
   raise exception 'Verify the pilot number first' using errcode='42501';
 end if;
 return wa_private.wa_preference(p_purpose,p_grant,p_revision,p_actor,p_verified_at);
end $$;
revoke all on function public.wa_preference(text,boolean,bigint,uuid,timestamptz) from public,anon;
grant execute on function public.wa_preference(text,boolean,bigint,uuid,timestamptz) to authenticated;
commit;
