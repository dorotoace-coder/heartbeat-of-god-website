begin;
-- Recover closed, unreleased requests without treating an advance as settled.
-- Existing scope/version/idempotency/approval/payment guards remain authoritative.
create or replace function preparation_private.command(p_request uuid,p_action text,p_service uuid,p_target uuid,p_version integer,p_body jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
<<prep>>
declare actor uuid:=auth.uid(); sig text; saved preparation_private.commands; plan preparation_private.plans;
 t preparation_private.tasks; f preparation_private.funding; expense public.treasury_expenses; person uuid; backup uuid;
 result jsonb; start_at timestamptz; next_status text; manager boolean;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_request is null or p_target is null or p_service is null or p_version is null or p_body is null or jsonb_typeof(p_body)<>'object' then raise exception 'Incomplete request' using errcode='22023'; end if;
 if octet_length(p_body::text)>6000 then raise exception 'Request too long' using errcode='22023'; end if;
 sig:=md5(jsonb_build_array(p_action,p_service,p_target,p_version,p_body)::text);
 perform pg_advisory_xact_lock(hashtextextended(actor::text||p_request::text,0));
 select * into saved from preparation_private.commands c where c.actor=prep.actor and request_id=p_request;
 if found then
  if saved.signature<>sig then raise exception 'Retry identifier already used for different changes' using errcode='22023'; end if;
  -- A retry never restores privileges that have since been revoked.
  if not preparation_private.manager(p_service) and not exists(select 1 from preparation_private.tasks x where x.id=p_target and x.service_id=p_service and (x.owner_id=actor or x.backup_id=actor))
    and not exists(select 1 from preparation_private.funding x join public.treasury_expenses e on e.id=x.expense_id where x.task_id=p_target and preparation_private.treasury(e.church_id)) then raise exception 'Assignment required' using errcode='42501'; end if;
  return saved.result;
 end if;
 if p_action in ('plan','cancel_plan','review_service') and p_target<>p_service then raise exception 'Choose the service being changed' using errcode='22023'; end if;
 -- Serialise first-plan creation as well as updates of an existing plan.
 perform pg_advisory_xact_lock(hashtextextended('preparation-service:'||p_service::text,0));
 select (s.service_date+s.service_time) at time zone 'Africa/Lagos' into start_at from public.pulse_services s where s.id=p_service;
 if not found or not isfinite(start_at) then raise exception 'Choose an existing service with a valid date' using errcode='22023'; end if;
 select * into plan from preparation_private.plans where service_id=p_service for update;
 if p_action='plan' then
  if not preparation_private.lead() then raise exception 'Lead Pastor approval required' using errcode='42501'; end if;
  if p_body- array['coordinator_email']::text[]<>'{}'::jsonb then raise exception 'Unknown fields' using errcode='22023'; end if;
  if coalesce(plan.version,0)<>p_version then raise exception 'This service changed. Refresh before editing.' using errcode='40001'; end if;
  person:=preparation_private.account(p_body->>'coordinator_email');
  if plan.service_id is null then insert into preparation_private.plans(service_id,coordinator_id,service_at) values(p_service,person,start_at);
  else update preparation_private.plans set coordinator_id=person,version=version+1 where service_id=p_service; end if;
  result:=jsonb_build_object('id',p_service,'version',p_version+1);
 elsif p_action in ('cancel_plan','review_service') then
  if not preparation_private.manager(p_service) then raise exception 'Service coordinator required' using errcode='42501'; end if;
  if plan.version is distinct from p_version then raise exception 'This service changed. Refresh before editing.' using errcode='40001'; end if;
  if p_action='cancel_plan' then update preparation_private.plans set cancelled=true,version=version+1 where service_id=p_service;
  else
   if plan.cancelled then raise exception 'This service preparation is cancelled' using errcode='22023'; end if;
   update preparation_private.plans set service_at=start_at,version=version+1 where service_id=p_service;
   update preparation_private.tasks set response='pending',backup_response='pending',status='todo',version=version+1 where service_id=p_service and not cancelled;
  end if;
  result:=jsonb_build_object('id',p_service,'version',p_version+1);
 else
  if plan.service_id is null then raise exception 'Set the service coordinator first' using errcode='22023'; end if;
  manager:=preparation_private.manager(p_service);
  select * into t from preparation_private.tasks where id=p_target for update;
  if found and t.service_id<>p_service then raise exception 'Assignment required' using errcode='42501'; end if;
  if coalesce(t.version,0)<>p_version then raise exception 'This duty changed. Refresh before editing.' using errcode='40001'; end if;
  if (plan.cancelled or coalesce(t.cancelled,false) or plan.service_at<>start_at) and p_action not in ('receipt','link_expense','balance') then raise exception 'Preparation cancelled or service changed; coordinator review required' using errcode='22023'; end if;
  select * into f from preparation_private.funding where task_id=p_target;
  if f.expense_id is not null then select * into expense from public.treasury_expenses where id=f.expense_id for update; end if;
  if p_action='save_task' then
   if not manager then raise exception 'Service coordinator required' using errcode='42501'; end if;
   if p_body-array['title','category','owner_email','backup_email','remove_backup','due_at','arrival_at']::text[]<>'{}'::jsonb then raise exception 'Unknown fields' using errcode='22023'; end if;
   person:=case when nullif(trim(p_body->>'owner_email'),'') is null then t.owner_id else preparation_private.account(p_body->>'owner_email') end;
   backup:=case when coalesce((p_body->>'remove_backup')::boolean,false) then null when nullif(trim(p_body->>'backup_email'),'') is null then t.backup_id else preparation_private.account(p_body->>'backup_email') end;
   if person is null then raise exception 'Choose the responsible worker' using errcode='22023'; end if;
   if f.released_at is not null and person<>t.owner_id then raise exception 'Resolve the existing advance before changing its recipient' using errcode='22023'; end if;
   if p_body->>'due_at' is null or p_body->>'due_at' !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' or not isfinite((p_body->>'due_at')::timestamptz) or (p_body->>'arrival_at' is not null and not isfinite((p_body->>'arrival_at')::timestamptz)) then raise exception 'Enter valid Lagos times' using errcode='22023'; end if;
   insert into preparation_private.tasks(id,service_id,title,category,owner_id,backup_id,due_at,arrival_at)
    values(p_target,p_service,trim(p_body->>'title'),p_body->>'category',person,backup,(p_body->>'due_at')::timestamptz,(p_body->>'arrival_at')::timestamptz)
    on conflict(id) do update set title=excluded.title,category=excluded.category,owner_id=excluded.owner_id,backup_id=excluded.backup_id,due_at=excluded.due_at,arrival_at=excluded.arrival_at,
     response='pending',backup_response='pending',status='todo',note='',version=tasks.version+1;
  elsif p_action='respond' then
   if t.id is null or actor not in (t.owner_id,coalesce(t.backup_id,t.owner_id)) then raise exception 'Respond only to your own duty' using errcode='42501'; end if;
   if actor=t.owner_id and t.status='done' then raise exception 'Reopen progress before changing a completed duty response' using errcode='22023'; end if;
   if p_body->>'response' is null or p_body->>'response' not in ('accepted','declined') then raise exception 'Accept or decline the duty' using errcode='22023'; end if;
   update preparation_private.tasks set response=case when actor=owner_id then p_body->>'response' else response end,
    backup_response=case when actor=backup_id then p_body->>'response' else backup_response end,version=version+1 where id=t.id;
  elsif p_action='status' then
   if not manager and actor is distinct from t.owner_id then raise exception 'Assigned worker required' using errcode='42501'; end if;
   if t.id is null or t.response<>'accepted' then raise exception 'The responsible worker must accept first' using errcode='22023'; end if;
   next_status:=p_body->>'status';
   if next_status is null or next_status not in ('todo','in_progress','blocked','done') or length(coalesce(p_body->>'note',''))>500 then raise exception 'Choose a valid task status and short note' using errcode='22023'; end if;
   if next_status='blocked' and length(trim(coalesce(p_body->>'note','')))<3 then raise exception 'Explain what is blocking this duty' using errcode='22023'; end if;
   if next_status='done' and f.task_id is not null and f.released_at is null and coalesce(expense.status::text,'') not in ('paid','rejected','voided') then raise exception 'Funding has not been recorded as released or paid' using errcode='22023'; end if;
   update preparation_private.tasks set status=next_status,note=trim(coalesce(p_body->>'note','')),version=version+1 where id=t.id;
  elsif p_action='cancel_task' then
   if not manager or t.id is null then raise exception 'Service coordinator required' using errcode='42501'; end if;
   update preparation_private.tasks set cancelled=true,version=version+1 where id=t.id;
  elsif p_action='use_backup' then
   if not manager or t.backup_id is null or t.backup_response<>'accepted' then raise exception 'A coordinator must choose a confirmed backup' using errcode='42501'; end if;
   if f.released_at is not null then raise exception 'Resolve the advance before changing its recipient' using errcode='22023'; end if;
   update preparation_private.tasks set owner_id=backup_id,backup_id=null,response='accepted',backup_response='pending',status='todo',note='',version=version+1 where id=t.id;
  elsif p_action='request_funding' then
   if t.id is null or (not manager and actor is distinct from t.owner_id) then raise exception 'Assigned worker required' using errcode='42501'; end if;
   if f.task_id is not null then raise exception 'A funding request already exists for this duty' using errcode='22023'; end if;
   if p_body->>'currency' is null or p_body->>'currency' not in ('NGN','CAD') or (p_body->>'amount')::numeric is null or (p_body->>'amount')::numeric='NaN'::numeric or (p_body->>'amount')::numeric<=0 or (p_body->>'amount')::numeric<>round((p_body->>'amount')::numeric,2) then raise exception 'Enter a positive amount with at most two decimals' using errcode='22023'; end if;
   insert into preparation_private.funding(task_id,requested_by,amount,currency) values(t.id,actor,(p_body->>'amount')::numeric,p_body->>'currency');
   update preparation_private.tasks set version=version+1 where id=t.id;
  elsif p_action='link_expense' then
   if f.task_id is null then raise exception 'Funding request required' using errcode='22023'; end if;
   if (plan.cancelled or t.cancelled) and f.receipt_at is null then raise exception 'Cancelled preparation permits only existing purchase settlement' using errcode='22023'; end if;
   select * into expense from public.treasury_expenses where id=(p_body->>'expense_id')::uuid for update;
   if not found or not preparation_private.treasury(expense.church_id) then raise exception 'Treasury access required for this expense' using errcode='42501'; end if;
   if f.expense_id is not null and not exists(select 1 from public.treasury_expenses old where old.id=f.expense_id and old.status::text='voided' and (f.released_at is null or f.receipt_at is not null)) then raise exception 'Void the previous expense before linking a correction' using errcode='22023'; end if;
   if expense.amount<>coalesce(f.actual_amount,f.amount) or expense.currency::text<>f.currency or expense.status::text not in ('requested','approved') then raise exception 'Choose a matching requested or approved expense' using errcode='22023'; end if;
   insert into preparation_private.expense_links(expense_id,task_id,linked_by) values(expense.id,t.id,actor);
   update preparation_private.funding set expense_id=expense.id where task_id=t.id;
   update preparation_private.tasks set version=version+1 where id=t.id;
  elsif p_action='release' then
   if expense.id is null or not preparation_private.treasury(expense.church_id) or not public.treasury_has_role(expense.church_id,array['admin','treasurer']::public.treasury_role[]) then raise exception 'Treasury payment authority required' using errcode='42501'; end if;
   if actor=t.owner_id or expense.status::text<>'approved' or f.released_at is not null then raise exception 'An approved expense and independent handover are required' using errcode='22023'; end if;
   if length(trim(coalesce(p_body->>'reference',''))) not between 3 and 160 then raise exception 'Enter the actual handover reference' using errcode='22023'; end if;
   update preparation_private.funding set released_by=actor,released_to=t.owner_id,released_at=clock_timestamp(),release_ref=trim(p_body->>'reference') where task_id=t.id;
   update preparation_private.tasks set version=version+1 where id=t.id;
  elsif p_action='balance' then
   if expense.id is null or not public.treasury_has_role(expense.church_id,array['admin','treasurer']::public.treasury_role[]) or actor=t.owner_id then raise exception 'Independent Treasury payment authority required' using errcode='42501'; end if;
   if f.receipt_at is null or f.actual_amount=f.amount or f.balance_ref is not null or length(trim(coalesce(p_body->>'reference',''))) not between 3 and 160 then raise exception 'A cost difference and actual balance adjustment reference are required' using errcode='22023'; end if;
   update preparation_private.funding set balance_ref=trim(p_body->>'reference') where task_id=t.id;
   update preparation_private.tasks set version=version+1 where id=t.id;
  elsif p_action='receipt' then
   if f.receipt_at is not null then raise exception 'Receipt already submitted; ask Treasury to review corrections' using errcode='22023'; end if;
   if f.released_at is null or actor is distinct from f.released_to then raise exception 'Only the advance recipient can submit its receipt' using errcode='42501'; end if;
   if length(trim(coalesce(p_body->>'reference',''))) not between 3 and 160 or (p_body->>'actual_amount')::numeric is null or (p_body->>'actual_amount')::numeric='NaN'::numeric or (p_body->>'actual_amount')::numeric<=0 or (p_body->>'actual_amount')::numeric<>round((p_body->>'actual_amount')::numeric,2) then raise exception 'Enter the actual cost and receipt reference' using errcode='22023'; end if;
   update preparation_private.funding set receipt_by=actor,receipt_at=clock_timestamp(),receipt_ref=trim(p_body->>'reference'),actual_amount=(p_body->>'actual_amount')::numeric where task_id=t.id;
   update preparation_private.tasks set version=version+1 where id=t.id;
  else raise exception 'Unknown preparation action' using errcode='22023';
  end if;
  result:=jsonb_build_object('id',p_target,'version',p_version+1);
 end if;
 insert into preparation_private.commands values(actor,p_request,sig,result);
 insert into preparation_private.audit(actor,action,target,version) values(actor,p_action,p_target,p_version+1);
 return result;
end $$;

revoke all on function preparation_private.command(uuid,text,uuid,uuid,integer,jsonb) from public,anon;
grant execute on function preparation_private.command(uuid,text,uuid,uuid,integer,jsonb) to authenticated;

-- Enforce the same preparation evidence when a linked expense is paid from the
-- existing Treasury workspace, not only through the preparation wrapper.
create function preparation_private.guard_linked_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare funding preparation_private.funding;
begin
 select * into funding from preparation_private.funding where expense_id=new.id;
 if found and (funding.receipt_at is null or funding.actual_amount is distinct from new.amount
   or funding.currency is distinct from new.currency::text
   or (funding.actual_amount<>funding.amount and funding.balance_ref is null)) then
  raise exception 'Review the preparation receipt, matching actual cost and any balance adjustment before paying this linked expense' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function preparation_private.guard_linked_payment() from public,anon,authenticated;
create trigger preparation_payment_evidence before update of status on public.treasury_expenses
for each row when (new.status::text='paid' and old.status is distinct from new.status)
execute function preparation_private.guard_linked_payment();
commit;
