begin;

-- Provision only by separate appointment. A replacement never inherits old requests.
create table workspace_private.conduct_reviewers (
  reviewer uuid primary key references auth.users(id),
  route text not null check(route in ('pastoral','independent')),
  label text not null check(length(trim(label)) between 2 and 80),
  active boolean not null default false,
  unique(reviewer,route)
);
create unique index current_conduct_route on workspace_private.conduct_reviewers(route) where active;
create table workspace_private.conduct_requests (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users(id),
  reviewer uuid not null,
  route text not null,
  contact text,
  check((closed_at is null) = (contact is not null)),
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  followed_at timestamptz,
  closed_at timestamptz,
  foreign key(reviewer,route) references workspace_private.conduct_reviewers(reviewer,route),
  check(sender<>reviewer),
  check(followed_at is null or acknowledged_at is not null),
  check(closed_at is null or followed_at is not null)
);
create unique index one_open_conversation on workspace_private.conduct_requests(sender,reviewer) where closed_at is null;
create index conduct_queue on workspace_private.conduct_requests(reviewer,created_at);
alter table workspace_private.conduct_reviewers enable row level security;
alter table workspace_private.conduct_requests enable row level security;
revoke all on workspace_private.conduct_reviewers,workspace_private.conduct_requests from public,anon,authenticated;

create view workspace_private.current_reviewers as
select r.* from workspace_private.conduct_reviewers r
join auth.users u on u.id=r.reviewer
where r.active and u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now()
and u.deleted_at is null
and (r.route='pastoral' or not exists (
  select from workspace_private.lead_pastors l where l.user_id=r.reviewer
));
revoke all on workspace_private.current_reviewers from public,anon,authenticated;

create function workspace_private.conduct(p_action text,p_target uuid,p_route text,p_contact text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  address text;
  ready boolean;
begin
  select email into address from auth.users where id=me and email_confirmed_at is not null
    and coalesce(banned_until,'-infinity')<=now() and deleted_at is null;
  if nullif(trim(address),'') is null then raise insufficient_privilege; end if;
  select count(*)=2 into ready from workspace_private.current_reviewers;
  if p_action='send' then
    if not ready or p_contact is distinct from address or me=p_target or not exists(
      select from workspace_private.current_reviewers where reviewer=p_target and route=p_route
    ) then raise insufficient_privilege; end if;
    insert into workspace_private.conduct_requests(sender,reviewer,route,contact)
      values(me,p_target,p_route,address)
      on conflict(sender,reviewer) where closed_at is null do nothing;
  elsif p_action in ('acknowledge','follow','close') then
    update workspace_private.conduct_requests c set
      acknowledged_at=case when p_action='acknowledge' then now() else acknowledged_at end,
      followed_at=case when p_action='follow' then now() else followed_at end,
      contact=case when p_action='close' then null else contact end,
      closed_at=case when p_action='close' then now() else closed_at end
    where c.id=p_target and c.reviewer=me and c.closed_at is null
      and exists(select from workspace_private.current_reviewers where reviewer=me)
      and p_action=case when acknowledged_at is null then 'acknowledge'
        when followed_at is null then 'follow' else 'close' end;
    if not found then raise insufficient_privilege; end if;
  elsif p_action is distinct from 'read' then raise insufficient_privilege;
  end if;
  return jsonb_build_object('contact',address,
    'routes',coalesce((select jsonb_agg(jsonb_build_object('route',route,'label',label,'id',reviewer) order by route)
      from workspace_private.current_reviewers where ready and reviewer<>me),'[]'),
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',c.id,'mine',c.sender=me,'route',c.route,'created',c.created_at,
      'contact',case when c.reviewer=me and c.closed_at is null then c.contact end,
      'status',case when c.closed_at is not null then 'Closed'
        when r.reviewer is null then 'Reviewer unavailable'
        when c.followed_at is not null then 'Follow-up'
        when c.acknowledged_at is not null then 'Acknowledged' else 'Received' end
    ) order by c.created_at desc)
    from workspace_private.conduct_requests c left join workspace_private.current_reviewers r
      on r.reviewer=c.reviewer where c.sender=me or (r.reviewer=me and c.closed_at is null)),'[]'));
end $$;
create function public.conduct_requests(p_action text default 'read',p_target uuid default null,p_route text default null,p_contact text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select workspace_private.conduct(p_action,p_target,p_route,p_contact)
$$;
revoke all on function workspace_private.conduct(text,uuid,text,text),public.conduct_requests(text,uuid,text,text) from public,anon,authenticated;
grant usage on schema workspace_private to authenticated;
grant execute on function workspace_private.conduct(text,uuid,text,text),public.conduct_requests(text,uuid,text,text) to authenticated;
commit;
