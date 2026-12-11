begin;
create schema preparation_private;
revoke all on schema preparation_private from public,anon;
grant usage on schema preparation_private to authenticated;
create table preparation_private.plans (
 service_id uuid primary key references public.pulse_services(id),
 coordinator_id uuid not null references auth.users(id),
 service_at timestamptz not null, cancelled boolean not null default false,
 version integer not null default 1
);
create table preparation_private.tasks (
 id uuid primary key, service_id uuid not null references preparation_private.plans(service_id),
 title text not null check(length(trim(title)) between 3 and 160),
 category text not null check(category in ('people','facilities','programme')),
 owner_id uuid not null references auth.users(id), backup_id uuid references auth.users(id),
 due_at timestamptz not null, arrival_at timestamptz,
 response text not null default 'pending' check(response in ('pending','accepted','declined')),
 backup_response text not null default 'pending' check(backup_response in ('pending','accepted','declined')),
 status text not null default 'todo' check(status in ('todo','in_progress','blocked','done')),
 note text not null default '' check(length(note)<=500),
 cancelled boolean not null default false, version integer not null default 1,
 check(backup_id is null or owner_id<>backup_id)
);
create index preparation_task_service on preparation_private.tasks(service_id);
create index preparation_task_owner on preparation_private.tasks(owner_id,service_id);
create index preparation_task_backup on preparation_private.tasks(backup_id,service_id) where backup_id is not null;
create table preparation_private.funding (
 task_id uuid primary key references preparation_private.tasks(id),
 requested_by uuid not null references auth.users(id),
 amount numeric(14,2) not null check(amount>0 and amount<>'NaN'::numeric), currency text not null check(currency in ('NGN','CAD')),
 expense_id uuid unique references public.treasury_expenses(id),
 released_by uuid references auth.users(id), released_to uuid references auth.users(id), released_at timestamptz,
 release_ref text check(length(release_ref) between 3 and 160),
 receipt_by uuid references auth.users(id), receipt_at timestamptz,
 receipt_ref text check(length(receipt_ref) between 3 and 160), balance_ref text check(length(balance_ref) between 3 and 160), actual_amount numeric(14,2) check(actual_amount>0 and actual_amount<>'NaN'::numeric)
);
create table preparation_private.expense_links (
 expense_id uuid primary key references public.treasury_expenses(id), task_id uuid not null references preparation_private.tasks(id), linked_by uuid not null, linked_at timestamptz not null default clock_timestamp()
);
create table preparation_private.commands (
 actor uuid not null references auth.users(id), request_id uuid not null,
 signature text not null, result jsonb not null, primary key(actor,request_id)
);
create table preparation_private.audit (
 id bigint generated always as identity primary key, actor uuid not null,
 action text not null, target uuid not null, version integer not null, happened_at timestamptz not null default clock_timestamp()
);
alter table preparation_private.plans enable row level security;
alter table preparation_private.tasks enable row level security;
alter table preparation_private.funding enable row level security;
alter table preparation_private.expense_links enable row level security;
alter table preparation_private.commands enable row level security;
alter table preparation_private.audit enable row level security;
revoke all on all tables in schema preparation_private from public,anon,authenticated;
revoke all on all sequences in schema preparation_private from public,anon,authenticated;

create function preparation_private.lead() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and training_private.is_lead_pastor();
$$;
create function preparation_private.treasury(p_church uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.treasury_has_role(p_church,array['admin','treasurer','approver']::public.treasury_role[]);
$$;
create function preparation_private.manager(p_service uuid) returns boolean language sql stable security definer set search_path='' as $$
 select preparation_private.lead() or exists(select 1 from preparation_private.plans where service_id=p_service and coordinator_id=auth.uid());
$$;
create function preparation_private.account(p_email text) returns uuid language plpgsql stable security definer set search_path='' as $$
declare target uuid;
begin
 select id into target from auth.users where lower(email)=lower(trim(p_email)) and email_confirmed_at is not null;
 if target is null then raise exception 'Use an existing verified login email' using errcode='22023'; end if;
 return target;
end $$;
create function preparation_private.person(p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce(nullif(trim(full_name),''),'Assigned worker') from public.profiles where id=p_user;
$$;

-- No raw table is exposed. Return only the actor's duties, managed service, or funding queue.
create function preparation_private.state() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); is_lead boolean; finance boolean;
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 is_lead:=preparation_private.lead();
 finance:=exists(select 1 from public.treasury_portal_access a where a.user_id=actor and preparation_private.treasury(a.church_id));
 return jsonb_build_object('actor',actor,'lead',is_lead,'finance',finance,
 'churches',coalesce((select jsonb_agg(a.church_id) from public.treasury_portal_access a where a.user_id=actor and preparation_private.treasury(a.church_id)),'[]'::jsonb),
 'expense_options',case when finance then coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'label',x.description,'amount',x.amount,'currency',x.currency::text,'status',x.status::text)) from (select e.* from public.treasury_expenses e where preparation_private.treasury(e.church_id) and e.status::text in ('requested','approved') and not exists(select 1 from preparation_private.expense_links l where l.expense_id=e.id) order by e.entry_date desc limit 100) x),'[]'::jsonb) else '[]'::jsonb end,
 'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'service_date',s.service_date,'service_time',s.service_time,
  'coordinator',preparation_private.person(p.coordinator_id),'version',coalesce(p.version,0),'cancelled',coalesce(p.cancelled,false),
  'needs_review',coalesce(p.service_at<>((s.service_date+s.service_time) at time zone 'Africa/Lagos'),false),
  'can_manage',preparation_private.manager(s.id)))
  from public.pulse_services s left join preparation_private.plans p on p.service_id=s.id
  where (is_lead and s.service_date between (now() at time zone 'Africa/Lagos')::date-14 and (now() at time zone 'Africa/Lagos')::date+180)
   or p.coordinator_id=actor or exists(select 1 from preparation_private.tasks t where t.service_id=s.id and (t.owner_id=actor or t.backup_id=actor or (finance and exists(select 1 from preparation_private.funding f where f.task_id=t.id))))),'[]'::jsonb),
 'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'service_id',t.service_id,'title',t.title,'category',t.category,
  'owner_id',t.owner_id,'owner',preparation_private.person(t.owner_id),'backup_id',t.backup_id,'backup',preparation_private.person(t.backup_id),
  'due_at',t.due_at,'arrival_at',t.arrival_at,'response',t.response,'backup_response',t.backup_response,'status',t.status,'note',t.note,'cancelled',t.cancelled,'version',t.version,
  'funding',case when f.task_id is null then null else jsonb_build_object('amount',f.amount,'currency',f.currency,'expense_id',f.expense_id,
   'expense_status',e.status::text,'released',f.released_at is not null,'receipt_submitted',f.receipt_at is not null,
   'actual_amount',f.actual_amount,'balance_recorded',f.balance_ref is not null,'receipt_ref',case when finance or actor=t.owner_id then f.receipt_ref else null end,
   'settled',coalesce(e.status::text='paid' and f.receipt_at is not null and e.amount=f.actual_amount and e.currency::text=f.currency and (f.actual_amount=f.amount or f.balance_ref is not null),false)) end))
 from preparation_private.tasks t left join preparation_private.funding f on f.task_id=t.id left join public.treasury_expenses e on e.id=f.expense_id
 where preparation_private.manager(t.service_id) or t.owner_id=actor or t.backup_id=actor or
  (finance and (e.id is null and f.task_id is not null or e.id is not null and preparation_private.treasury(e.church_id)))),'[]'::jsonb));
end $$;

create function preparation_private.command(p_request uuid,p_action text,p_service uuid,p_target uuid,p_version integer,p_body jsonb)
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
  if f.expense_id is not null then select * into expense from public.treasury_expenses where id=f.expense_id; end if;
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
   if next_status='done' and f.task_id is not null and f.released_at is null and coalesce(expense.status::text,'')<>'paid' then raise exception 'Funding has not been recorded as released or paid' using errcode='22023'; end if;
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
   select * into expense from public.treasury_expenses where id=(p_body->>'expense_id')::uuid;
   if not found or not preparation_private.treasury(expense.church_id) then raise exception 'Treasury access required for this expense' using errcode='42501'; end if;
   if f.expense_id is not null and not exists(select 1 from public.treasury_expenses old where old.id=f.expense_id and old.status::text='voided' and f.receipt_at is not null) then raise exception 'Void the previous expense before linking a correction' using errcode='22023'; end if;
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

create function public.preparation_state() returns jsonb language sql stable security invoker set search_path='' as $$select preparation_private.state()$$;
create function public.preparation_command(p_request uuid,p_action text,p_service uuid,p_target uuid,p_version integer,p_body jsonb) returns jsonb
 language sql security invoker set search_path='' as $$ select preparation_private.command(p_request,p_action,p_service,p_target,p_version,p_body) $$;
-- Keep legacy expense insertion/RLS/approval/payment logic authoritative. No new ledger.
create function public.preparation_create_expense(p_request uuid,p_service uuid,p_task uuid,p_version integer,p_expense uuid,p_church uuid,p_method public.pay_method,p_category public.expense_category)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare snapshot jsonb; task jsonb; previous public.treasury_expenses; linked jsonb;
begin
 snapshot:=public.preparation_state();
 select value into task from jsonb_array_elements(snapshot->'tasks') where value->>'id'=p_task::text and value->>'service_id'=p_service::text;
 if not coalesce(public.treasury_has_role(p_church,array['admin','treasurer']::public.treasury_role[]),false) or task is null or task->'funding'='null'::jsonb then raise exception 'Treasury funding request required' using errcode='42501'; end if;
 select * into previous from public.treasury_expenses where id=p_expense;
 if found then
  if previous.requested_by is distinct from auth.uid() or previous.amount<>coalesce((task->'funding'->>'actual_amount')::numeric,(task->'funding'->>'amount')::numeric) or previous.currency::text<>task->'funding'->>'currency' then raise exception 'Expense retry does not match' using errcode='22023'; end if;
 else
  insert into public.treasury_expenses(id,church_id,entry_date,category,description,amount,currency,method,paid_to,status,requested_by)
  values(p_expense,p_church,(now() at time zone 'Africa/Lagos')::date,p_category,task->>'title',coalesce((task->'funding'->>'actual_amount')::numeric,(task->'funding'->>'amount')::numeric),(task->'funding'->>'currency')::public.currency_code,p_method,task->>'owner','requested',auth.uid());
 end if;
 linked:=public.preparation_command(p_request,'link_expense',p_service,p_task,p_version,jsonb_build_object('expense_id',p_expense));
 return linked;
end $$;
revoke all on all functions in schema preparation_private from public,anon,authenticated;
grant execute on function preparation_private.state(),preparation_private.command(uuid,text,uuid,uuid,integer,jsonb) to authenticated;
revoke all on function public.preparation_state(),public.preparation_command(uuid,text,uuid,uuid,integer,jsonb),public.preparation_create_expense(uuid,uuid,uuid,integer,uuid,uuid,public.pay_method,public.expense_category) from public,anon;
grant execute on function public.preparation_state(),public.preparation_command(uuid,text,uuid,uuid,integer,jsonb),public.preparation_create_expense(uuid,uuid,uuid,integer,uuid,uuid,public.pay_method,public.expense_category) to authenticated;
-- Check the receipt/amount projection before invoking the unchanged Treasury payment guard.
create function public.preparation_pay_expense(p_task uuid,p_expense uuid) returns void
 language plpgsql security invoker set search_path='' as $$
declare snapshot jsonb; duty jsonb; expense public.treasury_expenses;
begin
 snapshot:=public.preparation_state();
 select value into duty from jsonb_array_elements(snapshot->'tasks') where value->>'id'=p_task::text;
 if duty is null or duty->'funding'->>'expense_id' is distinct from p_expense::text then raise exception 'Linked funding request required' using errcode='42501'; end if;
 select * into expense from public.treasury_expenses where id=p_expense;
 if not found or not public.treasury_has_role(expense.church_id,array['admin','treasurer']::public.treasury_role[]) then raise exception 'Treasury payment authority required' using errcode='42501'; end if;
 if duty->'funding'->>'receipt_ref' is null or (duty->'funding'->>'actual_amount')::numeric is distinct from expense.amount
   or (duty->'funding'->>'currency') is distinct from expense.currency::text
   or ((duty->'funding'->>'actual_amount')::numeric<>(duty->'funding'->>'amount')::numeric and not (duty->'funding'->>'balance_recorded')::boolean) then
  raise exception 'Review the actual receipt, correct the ledger amount and record any balance adjustment first' using errcode='22023';
 end if;
 perform public.treasury_pay_expense(p_expense,null,duty->'funding'->>'receipt_ref');
end $$;
revoke all on function public.preparation_pay_expense(uuid,uuid) from public,anon;
grant execute on function public.preparation_pay_expense(uuid,uuid) to authenticated;
commit;
