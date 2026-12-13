-- Church designation (Pastor, Elder, Minister, Deacon, Deaconess, Steward, Disciple)
-- shown beside a staff member's name inside Pulse OS. Pastors set it.
begin;

create table public.staff_designations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  designation text not null check (designation in ('pastor','elder','minister','deacon','deaconess','steward','disciple')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.staff_designations enable row level security;
revoke all on table public.staff_designations from public, anon, authenticated;

create function public.set_staff_designation(p_user uuid, p_designation text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.staff_workspace() is distinct from 'pastor' then
    raise exception 'Only a pastor can set designations' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'Unknown person' using errcode = '22023';
  end if;
  if p_designation is null or p_designation = '' then
    delete from public.staff_designations where user_id = p_user;
    return;
  end if;
  if p_designation not in ('pastor','elder','minister','deacon','deaconess','steward','disciple') then
    raise exception 'Unknown designation' using errcode = '22023';
  end if;
  insert into public.staff_designations(user_id, designation, updated_at, updated_by)
  values (p_user, p_designation, now(), auth.uid())
  on conflict (user_id) do update set designation = excluded.designation, updated_at = now(), updated_by = auth.uid();
end;
$$;
revoke all on function public.set_staff_designation(uuid, text) from public, anon, authenticated;
grant execute on function public.set_staff_designation(uuid, text) to authenticated;

drop function public.pastor_staff_access();
create function public.pastor_staff_access()
returns table(user_id uuid, email text, full_name text, department text, account_confirmed boolean, last_sign_in_at timestamptz, designation text)
language sql stable security definer set search_path = '' as $$
  with roles as (
    select user_id, office::text as department from public.treasury_portal_access
    union all
    select id, 'administrator'::text from public.profiles where role = 'owner'
    union all
    select user_id, 'media'::text from public.media_vault_staff
    union all
    select user_id, case when can_submit then 'attendance' else 'service_lead' end
      from public.service_attendance_access
    union all
    select id, 'foundation_school'::text from public.foundation_teachers
    union all
    select user_id, 'evangelism'::text from public.outreach_workers
  ), assignments as (
    select roles.user_id,
      case when bool_or(roles.department = 'pastor') then 'pastor'
           when bool_or(roles.department = 'administrator') then 'administrator'
           when count(distinct roles.department) = 1 then min(roles.department)
           else 'multiple_assignments' end as department
    from roles group by roles.user_id
  )
  select u.id, u.email::text,
    coalesce(nullif(trim(p.full_name), ''), nullif(trim(t.full_name), ''),
             nullif(trim(o.full_name), ''), u.email::text),
    a.department, u.email_confirmed_at is not null, u.last_sign_in_at, d.designation
  from assignments a
  join auth.users u on u.id = a.user_id
  left join public.profiles p on p.id = a.user_id
  left join public.foundation_teachers t on t.id = a.user_id
  left join public.outreach_workers o on o.user_id = a.user_id
  left join public.staff_designations d on d.user_id = a.user_id
  where public.staff_workspace() = 'pastor'
  order by case when a.department = 'pastor' then 0 when a.department = 'administrator' then 1 else 2 end,
           lower(coalesce(nullif(trim(p.full_name), ''), u.email::text));
$$;
revoke all on function public.pastor_staff_access() from public, anon, authenticated;
grant execute on function public.pastor_staff_access() to authenticated;

commit;
