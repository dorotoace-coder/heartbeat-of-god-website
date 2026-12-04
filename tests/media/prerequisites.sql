create table public.sermons(id uuid primary key,title text);
alter table public.sermons enable row level security;
grant select,delete on public.sermons to authenticated;
create policy "Public read access for sermons" on public.sermons for select using(true);
create or replace function public.hbg_has_staff_role(allowed text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.staff_workspace() = 'pastor', false)
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role::text = any(allowed)
    );
$$;
