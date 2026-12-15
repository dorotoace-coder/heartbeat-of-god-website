-- Read and write gates from the pre-migration Treasury schema. These require
-- the real treasury_has_role function installed by the access migration.
create policy expenses_read on public.treasury_expenses for select to authenticated
  using (public.treasury_has_role(church_id,array['admin','treasurer','approver','viewer']::public.treasury_role[]));
create policy income_read on public.treasury_income for select to authenticated
  using (public.treasury_has_role(church_id,array['admin','treasurer','approver','viewer']::public.treasury_role[]));
create policy members_read on public.treasury_members for select to authenticated
  using (public.treasury_has_role(church_id,array['admin','treasurer','approver','viewer']::public.treasury_role[]));
create policy settings_read on public.treasury_settings for select to authenticated
  using (public.treasury_has_role(church_id,array['admin','treasurer','approver','viewer']::public.treasury_role[]));
create policy givers_read on public.treasury_givers for select to authenticated
  using (public.treasury_has_role(church_id,array['admin','treasurer']::public.treasury_role[]));
create policy expenses_insert on public.treasury_expenses for insert to authenticated
  with check (public.treasury_has_role(church_id,array['admin','treasurer']::public.treasury_role[]) and requested_by=auth.uid());
create policy income_insert on public.treasury_income for insert to authenticated
  with check (public.treasury_has_role(church_id,array['admin','treasurer']::public.treasury_role[]) and entered_by=auth.uid()
    and confirmed_by is null and confirmed_at is null and reverses_id is null);
create policy givers_insert on public.treasury_givers for insert to authenticated
  with check (public.treasury_has_role(church_id,array['admin','treasurer']::public.treasury_role[]) and created_by=auth.uid());
create policy givers_update on public.treasury_givers for update to authenticated
  using (public.treasury_has_role(church_id,array['admin','treasurer']::public.treasury_role[]))
  with check (public.treasury_has_role(church_id,array['admin','treasurer']::public.treasury_role[]));
create policy members_admin_insert on public.treasury_members for insert to authenticated
  with check (public.treasury_has_role(church_id,array['admin']::public.treasury_role[]));
create policy members_admin_update on public.treasury_members for update to authenticated
  using (public.treasury_has_role(church_id,array['admin']::public.treasury_role[]))
  with check (public.treasury_has_role(church_id,array['admin']::public.treasury_role[]));
create policy settings_admin_write on public.treasury_settings for all to authenticated
  using (public.treasury_has_role(church_id,array['admin']::public.treasury_role[]))
  with check (public.treasury_has_role(church_id,array['admin']::public.treasury_role[]));
