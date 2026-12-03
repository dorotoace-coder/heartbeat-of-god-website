begin;
create table public.learning_journey (
 user_id uuid primary key references auth.users on delete cascade,
 welcomed_at timestamptz,
 training_emails boolean not null default false,
 preference_updated_at timestamptz not null default now()
);
alter table public.learning_journey enable row level security;
revoke all on public.learning_journey from public,anon,authenticated;
grant select on public.learning_journey to authenticated;
create policy journey_self on public.learning_journey for select to authenticated using(user_id=auth.uid());

create table training_private.record_requests (
 actor uuid not null references auth.users,
 request_id uuid not null,
 payload jsonb not null,
 result jsonb not null,
 primary key(actor,request_id)
);
revoke all on training_private.record_requests from public,anon,authenticated;

create function training_private.record_request(p_request uuid,p_learner uuid,p_module text,p_revision integer,p_lessons text[],p_answers jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb; previous training_private.record_requests; result jsonb;
begin
 if auth.uid() is null or p_request is null then raise exception 'Sign in and use a request ID' using errcode='42501'; end if;
 if not training_private.owns(p_learner) and not training_private.can_review(p_learner,p_module) then
   raise exception 'Assigned learner access required' using errcode='42501';
 end if;
 if not exists(select 1 from public.training_modules where id=p_module and revision=p_revision and status='published') then
   raise exception 'Published course required' using errcode='42501';
 end if;
 payload=jsonb_build_object('learner',p_learner,'module',p_module,'revision',p_revision,'lessons',p_lessons,'answers',p_answers);
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text||p_request::text));
 select * into previous from training_private.record_requests where actor=auth.uid() and request_id=p_request;
 if found then
   if previous.payload<>payload then raise exception 'Retry the original submission' using errcode='22023'; end if;
   return previous.result;
 end if;
 result=public.training_record(p_learner,p_module,p_revision,p_lessons,p_answers);
 insert into training_private.record_requests values(auth.uid(),p_request,payload,result);
 return result;
end $$;
revoke all on function training_private.record_request(uuid,uuid,text,integer,text[],jsonb) from public,anon;
grant execute on function training_private.record_request(uuid,uuid,text,integer,text[],jsonb) to authenticated;
create function public.training_record_request(p_request uuid,p_learner uuid,p_module text,p_revision integer,p_lessons text[],p_answers jsonb default null)
returns jsonb language sql security invoker set search_path='' as $$
 select training_private.record_request(p_request,p_learner,p_module,p_revision,p_lessons,p_answers)
$$;
revoke all on function public.training_record_request(uuid,uuid,text,integer,text[],jsonb) from public,anon;
grant execute on function public.training_record_request(uuid,uuid,text,integer,text[],jsonb) to authenticated;

create table training_private.mail_queue (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users,
 learner_id uuid not null references public.training_learners,
 module_id text not null,
 revision integer not null,
 kind text not null check(kind in ('quiz_result','course_approved')),
 event_number integer not null,
 correct integer not null,
 total integer not null,
 status text not null default 'queued' check(status in ('queued','claimed','sent','failed','cancelled')),
 claim uuid,
 claimed_at timestamptz,
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 unique(learner_id,module_id,revision,kind,event_number)
);
revoke all on training_private.mail_queue from public,anon,authenticated;

create function training_private.queue_progress_mail() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 select l.user_id into recipient from public.training_learners l
 join public.learning_journey j on j.user_id=l.user_id and j.training_emails
 where l.id=new.learner_id and l.active;
 if recipient is null then return new; end if;
 if (tg_op='INSERT' and new.quiz_attempts>0) or (tg_op='UPDATE' and new.quiz_attempts>old.quiz_attempts and not old.quiz_passed) then
   insert into training_private.mail_queue(user_id,learner_id,module_id,revision,kind,event_number,correct,total)
   values(recipient,new.learner_id,new.module_id,new.revision,'quiz_result',new.quiz_attempts,new.quiz_correct,new.quiz_total)
   on conflict do nothing;
 end if;
 if new.approved_at is not null and (tg_op='INSERT' or old.approved_at is null) then
   insert into training_private.mail_queue(user_id,learner_id,module_id,revision,kind,event_number,correct,total)
   values(recipient,new.learner_id,new.module_id,new.revision,'course_approved',0,new.quiz_correct,new.quiz_total)
   on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function training_private.queue_progress_mail() from public,anon,authenticated;
create trigger training_progress_mail after insert or update on public.training_progress
for each row execute function training_private.queue_progress_mail();

create function public.learning_journey_state() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select jsonb_build_object(
   'welcomed_at',(select welcomed_at from public.learning_journey where user_id=auth.uid()),
   'training_emails',coalesce((select training_emails from public.learning_journey where user_id=auth.uid()),false),
   'profile_complete',exists(select 1 from public.member_profile_intake where user_id=auth.uid()),
   'membership_reviewed',exists(select 1 from public.member_profile_intake where user_id=auth.uid() and member_type='member' and reviewed_at is not null),
   'serving',cardinality(public.staff_workspaces())>0,
   'courses',coalesce((select jsonb_agg(jsonb_build_object(
     'id',m.id,'title',m.content->>'title','revision',m.revision,
     'read',coalesce(cardinality(p.read_lesson_ids),0),'lessons',jsonb_array_length(m.content->'lessons'),
     'quiz_passed',coalesce(p.quiz_passed,false),'approved',p.approved_at is not null,
     'email_status',(select q.status from training_private.mail_queue q where q.learner_id=l.id and q.module_id=m.id and q.revision=m.revision order by q.created_at desc,q.id desc limit 1)
   ) order by m.id)
   from public.training_learners l join public.training_enrolments e on e.learner_id=l.id
   join public.training_modules m on m.id=e.module_id and m.status='published'
   left join public.training_progress p on p.learner_id=l.id and p.module_id=m.id and p.revision=m.revision
   where l.user_id=auth.uid() and l.active),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function public.learning_journey_state() from public,anon;
grant execute on function public.learning_journey_state() to authenticated;

create function public.learning_journey_update(p_dismiss boolean default false,p_training_emails boolean default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 insert into public.learning_journey(user_id,welcomed_at,training_emails)
 values(auth.uid(),case when p_dismiss then now() end,coalesce(p_training_emails,false))
 on conflict(user_id) do update set
 welcomed_at=case when p_dismiss then coalesce(public.learning_journey.welcomed_at,now()) else public.learning_journey.welcomed_at end,
 training_emails=coalesce(p_training_emails,public.learning_journey.training_emails),
 preference_updated_at=case when p_training_emails is not null then now() else public.learning_journey.preference_updated_at end;
 if p_training_emails=false then
   update training_private.mail_queue set status='cancelled',finished_at=now() where user_id=auth.uid() and status='queued';
 end if;
end $$;
revoke all on function public.learning_journey_update(boolean,boolean) from public,anon;
grant execute on function public.learning_journey_update(boolean,boolean) to authenticated;

-- The established ministry mailer gets only these narrow queue operations.
do $$begin if not exists(select 1 from pg_roles where rolname='hbg_ops_mailer') then create role hbg_ops_mailer nologin; end if; end$$;

create function training_private.mail_eligible(q training_private.mail_queue) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.learning_journey j join auth.users u on u.id=j.user_id
 join public.training_learners l on l.id=q.learner_id and l.user_id=u.id and l.active
 join public.training_modules m on m.id=q.module_id and m.revision=q.revision and m.status='published'
 join public.training_progress p on p.learner_id=l.id and p.module_id=m.id and p.revision=m.revision
 where j.user_id=q.user_id and j.training_emails and u.email_confirmed_at is not null
 and not exists(select 1 from public.email_suppressions s where lower(s.email)=lower(u.email))
 and (q.kind='quiz_result' or p.approved_at is not null))
$$;
revoke all on function training_private.mail_eligible(training_private.mail_queue) from public,anon,authenticated;

create function public.training_due_messages(p_dry boolean default true,p_limit integer default 20)
returns table(message_id uuid,claim_id uuid,email text,module_id text,title text,kind text,correct integer,total integer)
language plpgsql security definer set search_path='' as $$
declare q training_private.mail_queue; token uuid;
begin
 for q in select queue.* from training_private.mail_queue queue
   where queue.status='queued' and queue.created_at>now()-interval '7 days'
   and training_private.mail_eligible(queue)
   and (select count(*) from training_private.mail_queue sent where sent.user_id=queue.user_id
     and sent.status in ('claimed','sent') and sent.claimed_at>now()-interval '1 day')<10
   order by queue.created_at,queue.id limit greatest(0,least(coalesce(p_limit,20),20)) for update skip locked
 loop
   if not p_dry and (select count(*) from training_private.mail_queue recent where recent.user_id=q.user_id
      and recent.status in ('claimed','sent') and recent.claimed_at>now()-interval '1 day')>=10 then continue; end if;
   token=gen_random_uuid();
   if not p_dry then
     update training_private.mail_queue set status='claimed',claim=token,claimed_at=now() where id=q.id;
   end if;
   return query select q.id,case when p_dry then null::uuid else token end,u.email::text,q.module_id,
     m.content->>'title',q.kind,q.correct,q.total from auth.users u
     join public.training_modules m on m.id=q.module_id and m.revision=q.revision where u.id=q.user_id;
 end loop;
end $$;
revoke all on function public.training_due_messages(boolean,integer) from public,anon,authenticated;
grant execute on function public.training_due_messages(boolean,integer) to hbg_ops_mailer,service_role;

create function public.training_mail_can_send(p_id uuid,p_claim uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from training_private.mail_queue q where q.id=p_id and q.claim=p_claim
   and q.status='claimed' and training_private.mail_eligible(q))
$$;
revoke all on function public.training_mail_can_send(uuid,uuid) from public,anon,authenticated;
grant execute on function public.training_mail_can_send(uuid,uuid) to hbg_ops_mailer,service_role;

create function public.training_mail_finish(p_id uuid,p_claim uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','failed','cancelled') then raise exception 'Invalid mail result'; end if;
 update training_private.mail_queue set status=p_status,finished_at=now()
 where id=p_id and claim=p_claim and status='claimed';
 if not found then raise exception 'Message claim unavailable'; end if;
end $$;
revoke all on function public.training_mail_finish(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.training_mail_finish(uuid,uuid,text) to hbg_ops_mailer,service_role;
commit;
