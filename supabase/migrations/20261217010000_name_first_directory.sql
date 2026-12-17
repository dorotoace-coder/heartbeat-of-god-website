begin;

-- A verified account is eligible for selection. It is not proof of membership.
-- Do not join unrelated people by name, email, phone or imported contact details.
create function workspace_private.people_index() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if preparation_private.lead() is not true or public.staff_workspace() is distinct from 'pastor' then
   raise exception 'Lead Pastor required' using errcode='42501';
 end if;
 return (
   with accounts as (
     select u.id as user_id, u.email::text as email,
       coalesce(nullif(trim(m.full_name),''),nullif(trim(p.full_name),''),
                nullif(trim(a.display_name),''),nullif(trim(s.full_name),'')) as full_name,
       m.person_id, d.designation, coalesce(s.department,case when a.active then 'pastorate' end) as department
     from auth.users u
     left join public.profiles p on p.id=u.id
     left join public.member_profile_intake m on m.user_id=u.id and m.reviewed_at is not null
     left join public.staff_designations d on d.user_id=u.id
     left join public.pastorate_assignments a on a.user_id=u.id and a.active
     left join public.pastor_staff_access() s on s.user_id=u.id
     where u.email_confirmed_at is not null and nullif(trim(u.email),'') is not null
       and u.deleted_at is null and coalesce(u.banned_until,'-infinity') <= now()
   )
   select coalesce(jsonb_agg(to_jsonb(accounts) order by lower(full_name),user_id),'[]'::jsonb)
   from accounts where full_name is not null and position('@' in full_name)=0
 );
end $$;
revoke all on function workspace_private.people_index() from public,anon,authenticated;
grant execute on function workspace_private.people_index() to authenticated;

create function public.pulse_people_index() returns jsonb
language sql stable security invoker set search_path='' as $$
 select workspace_private.people_index()
$$;
revoke all on function public.pulse_people_index() from public,anon,authenticated;
grant execute on function public.pulse_people_index() to authenticated;

commit;
