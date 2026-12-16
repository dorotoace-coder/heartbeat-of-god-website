begin;

-- Copy only the reviewed duty definitions. All dates succeed or roll back together.
create function preparation_private.repeat_duties(
  p_request uuid, p_source uuid, p_version integer, p_duties jsonb, p_dates jsonb
) returns integer language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  signature_key text := md5(jsonb_build_array('repeat',p_source,p_version,p_duties,p_dates)::text);
  previous preparation_private.commands;
  origin preparation_private.plans;
  destination preparation_private.plans;
  source_day public.pulse_services;
  target_day public.pulse_services;
  duty preparation_private.tasks;
  chosen record;
  entry record;
  start_at timestamptz;
  shift_by interval;
  replacement uuid;
  created uuid;
  added integer := 0;
  is_lead boolean := coalesce(preparation_private.lead(),false);
begin
  if me is null or preparation_private.manager(p_source) is not true then
    raise exception 'Manage both services to repeat duties.' using errcode='42501';
  end if;
  if p_request is null or jsonb_typeof(p_duties) is distinct from 'array'
     or jsonb_typeof(p_dates) is distinct from 'array'
     or jsonb_array_length(p_duties) not between 1 and 100
     or jsonb_array_length(p_dates) not between 1 and 12 then
    raise exception 'Choose 1–100 duties and 1–12 services.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text||p_request::text,0));
  select * into previous from preparation_private.commands where actor=me and request_id=p_request;
  if found then
    if previous.signature<>signature_key or exists (
      select from jsonb_to_recordset(p_dates) x(id uuid) where preparation_private.manager(x.id) is not true
    ) then raise exception 'Cannot repeat this request.' using errcode='42501'; end if;
    return (previous.result->>'added')::integer;
  end if;

  -- Share the lock order and key used by preparation commands.
  for chosen in select id from jsonb_to_recordset(p_dates) x(id uuid) union select p_source order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('preparation-service:'||chosen.id::text,0));
  end loop;
  select * into origin from preparation_private.plans where service_id=p_source for update;
  select * into source_day from public.pulse_services where id=p_source for share;
  if origin.service_id is null or origin.cancelled or origin.version is distinct from p_version
    or origin.service_at is distinct from ((source_day.service_date+source_day.service_time) at time zone 'Africa/Lagos')
    or preparation_private.manager(p_source) is not true then
    raise exception 'The original service changed. Refresh and review the checklist.';
  end if;
  for chosen in select * from jsonb_to_recordset(p_dates) x(id uuid,version integer,starts timestamptz) order by id loop
    select * into destination from preparation_private.plans where service_id=chosen.id for update;
    if not is_lead and destination.coordinator_id is distinct from me then
      raise exception 'Manage both services to repeat duties.' using errcode='42501';
    end if;
    select * into target_day from public.pulse_services where id=chosen.id for share;
    start_at:=(target_day.service_date+target_day.service_time) at time zone 'Africa/Lagos';
    if target_day.id is null or start_at<=now() or chosen.starts is distinct from start_at
      or target_day.service_date<=source_day.service_date
      or (target_day.service_date-source_day.service_date)%7<>0
      or lower(trim(target_day.title))<>lower(trim(source_day.title))
      or coalesce(destination.version,0) is distinct from chosen.version
      or destination.cancelled or destination.service_at<>start_at then
      raise exception 'A service changed or is no longer upcoming. Refresh and review the dates.';
    end if;
    if destination.service_id is null then
      if not is_lead or not exists(select from auth.users where id=origin.coordinator_id
        and email_confirmed_at is not null and coalesce(banned_until,'-infinity')<=now()) then
        raise exception 'Set an active coordinator first.';
      end if;
      insert into preparation_private.plans(service_id,coordinator_id,service_at)
        values(chosen.id,origin.coordinator_id,start_at);
      insert into preparation_private.audit(actor,action,target,version) values(me,'plan',chosen.id,1);
    end if;
    shift_by:=start_at-origin.service_at;
    for entry in select * from jsonb_to_recordset(p_duties) d(id uuid,version integer) order by id loop
      select * into duty from preparation_private.tasks where id=entry.id and service_id=p_source for share;
      if duty.id is null or duty.cancelled or duty.response='declined' or duty.version is distinct from entry.version then
        raise exception 'A duty changed. Refresh and review the checklist.';
      end if;
      replacement:=case when duty.backup_response<>'declined' then duty.backup_id end;
      if exists(select from unnest(array[duty.owner_id,replacement]) w(person)
        where person is not null and (not exists(select from auth.users where id=person
          and email_confirmed_at is not null and coalesce(banned_until,'-infinity')<=now())
          or exists(select from duty_absence_private.notices where service_id=chosen.id and worker_id=person))) then
        raise exception 'A worker or backup is unavailable. Leave that duty out and assign it separately.';
      end if;
      if duty.due_at+shift_by<=now() or duty.arrival_at+shift_by<=now() then
        raise exception 'A deadline or arrival has passed. Add that duty separately with new times.';
      end if;
      if exists(select from preparation_private.tasks t where t.service_id=chosen.id
        and t.owner_id=duty.owner_id and lower(trim(t.title))=lower(trim(duty.title))) then
        raise exception 'A matching duty already exists. Refresh and check the service.';
      end if;
      created:=gen_random_uuid();
      insert into preparation_private.tasks(id,service_id,title,category,owner_id,backup_id,due_at,arrival_at)
        values(created,chosen.id,duty.title,duty.category,duty.owner_id,replacement,duty.due_at+shift_by,duty.arrival_at+shift_by);
      insert into preparation_private.audit(actor,action,target,version) values(me,'repeat_duty',created,1);
      added:=added+1;
    end loop;
  end loop;
  insert into preparation_private.commands(actor,request_id,signature,result)
    values(me,p_request,signature_key,jsonb_build_object('added',added));
  return added;
end $$;

create function public.repeat_service_duties(p_request uuid,p_source uuid,p_version integer,p_duties jsonb,p_dates jsonb)
returns integer language sql security invoker set search_path='' as $$
  select preparation_private.repeat_duties(p_request,p_source,p_version,p_duties,p_dates)
$$;
revoke all on function preparation_private.repeat_duties(uuid,uuid,integer,jsonb,jsonb),
 public.repeat_service_duties(uuid,uuid,integer,jsonb,jsonb) from public,anon;
grant execute on function preparation_private.repeat_duties(uuid,uuid,integer,jsonb,jsonb),
 public.repeat_service_duties(uuid,uuid,integer,jsonb,jsonb) to authenticated;
commit;
