begin;
-- Keep the preparation reminder attached to the appointment when the lead changes it.
alter table preparation_private.plans add column coordinator_duty uuid unique;
create function preparation_private.sync_coordinator_duty() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.coordinator_duty is null then return new; end if;
 if tg_op='INSERT' then
   insert into preparation_private.tasks(id,service_id,title,category,owner_id,due_at)
   values(new.coordinator_duty,new.service_id,'Coordinate service preparation','programme',new.coordinator_id,
          greatest(now(),new.service_at-interval '1 day'));
 elsif new.coordinator_id is distinct from old.coordinator_id or new.service_at is distinct from old.service_at then
   update preparation_private.tasks set owner_id=new.coordinator_id, response='pending',status='todo',note='',
     due_at=greatest(now(),new.service_at-interval '1 day'),version=version+1
     where id=new.coordinator_duty;
 end if;
 return new;
end $$;
revoke all on function preparation_private.sync_coordinator_duty() from public,anon,authenticated;
create trigger sync_coordinator_duty after insert or update on preparation_private.plans
 for each row execute function preparation_private.sync_coordinator_duty();

-- A coordinator confirmation belongs to the plan. Ordinary duties with
-- identical titles must remain independently editable.
create function preparation_private.series_state() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare snapshot jsonb:=preparation_private.state();
begin
 return jsonb_set(snapshot,'{tasks}',coalesce((
   select jsonb_agg(case when p.coordinator_duty is null then t.entry
     else t.entry||'{"coordinator_duty":true}'::jsonb end order by t.seq)
   from jsonb_array_elements(snapshot->'tasks') with ordinality t(entry,seq)
   left join preparation_private.plans p on p.coordinator_duty=(t.entry->>'id')::uuid
 ),'[]'::jsonb));
end $$;
revoke all on function preparation_private.series_state() from public,anon;
grant execute on function preparation_private.series_state() to authenticated;
create or replace function public.preparation_state() returns jsonb
 language sql stable security invoker set search_path='' as $$select preparation_private.series_state()$$;

create function preparation_private.guard_coordinator_duty() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='funding' then
   if exists(select from preparation_private.plans where coordinator_duty=new.task_id) then
     raise exception 'Use a separate duty for funding' using errcode='22023';
   end if;
 elsif exists(select from preparation_private.plans p where p.coordinator_duty=old.id
    and (new.owner_id<>p.coordinator_id or new.cancelled or new.backup_id is not null
         or new.title<>old.title or new.category<>old.category)) then
   raise exception 'Change the coordinator on the service' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function preparation_private.guard_coordinator_duty() from public,anon,authenticated;
create trigger protect_coordinator before update on preparation_private.tasks
 for each row execute function preparation_private.guard_coordinator_duty();
create trigger protect_coordinator_funding before insert on preparation_private.funding
 for each row execute function preparation_private.guard_coordinator_duty();

create function preparation_private.schedule_series(p_title text,p_time time,p_dates jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
 item record; slot uuid; start_at timestamptz; total integer:=0;
 today date:=(now() at time zone 'Africa/Lagos')::date;
 eligible jsonb;
begin
 if preparation_private.lead() is not true or public.staff_workspace() is distinct from 'pastor'
    or public.can_add_pulse_service() is not true then
   raise exception 'Lead Pastor calendar access required' using errcode='42501';
 end if;
 if coalesce(length(trim(p_title)),0) not between 1 and 100 or p_time is null or p_time>=time '24:00'
    or extract(second from p_time)<>0 or jsonb_typeof(p_dates) is distinct from 'array'
    or jsonb_array_length(p_dates) not between 1 and 26 then
   raise exception 'Check the service details' using errcode='22023';
 end if;
 eligible:=workspace_private.people_index();
 for item in select * from jsonb_to_recordset(p_dates) x(day date,person uuid,existing uuid) order by day loop
   start_at:=(item.day+p_time) at time zone 'Africa/Lagos';
   if item.day is null or item.day>today+180 or start_at<=now() then
     raise exception 'Choose upcoming services within 180 days' using errcode='22023';
   end if;
   if not exists(select from jsonb_array_elements(eligible) a where a->>'user_id'=item.person::text) then
     raise exception 'Check the coordinator for %',item.day using errcode='22023';
   end if;
   if item.existing is null then
     insert into public.pulse_services(title,service_date,service_time) values(trim(p_title),item.day,p_time)
      on conflict(service_date,service_time) do nothing returning id into slot;
   else
     select id into slot from public.pulse_services where id=item.existing and service_date=item.day
       and service_time=p_time and lower(trim(title))=lower(trim(p_title)) for update;
   end if;
   if slot is null or exists(select from preparation_private.plans where service_id=slot) then
     raise exception 'Calendar changed on %. Refresh and review.',item.day using errcode='40001';
   end if;
   if exists(select from duty_absence_private.notices where service_id=slot and worker_id=item.person)
     or exists(select from preparation_private.tasks t join public.pulse_services s on s.id=t.service_id
       join preparation_private.plans p on p.service_id=t.service_id
       where s.service_date=item.day and not t.cancelled and not p.cancelled and
       ((t.owner_id=item.person and t.response='declined') or exists(
         select from duty_absence_private.notices n where n.service_id=t.service_id and n.worker_id=item.person))) then
     raise exception 'Check availability on %',item.day using errcode='22023';
   end if;
   insert into preparation_private.plans(service_id,coordinator_id,service_at,coordinator_duty)
    values(slot,item.person,start_at,gen_random_uuid());
   insert into preparation_private.audit(actor,action,target,version) values(auth.uid(),'plan',slot,1);
   total:=total+1;
 end loop;
 return total;
end $$;
create function public.schedule_service_series(p_title text,p_time time,p_dates jsonb)
returns integer language sql security invoker set search_path='' as $$
 select preparation_private.schedule_series(p_title,p_time,p_dates)
$$;
revoke all on function public.schedule_service_series(text,time,jsonb),preparation_private.schedule_series(text,time,jsonb) from public,anon;
grant execute on function public.schedule_service_series(text,time,jsonb),preparation_private.schedule_series(text,time,jsonb) to authenticated;
commit;
