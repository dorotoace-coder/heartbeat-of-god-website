begin;

-- Match the existing media.delete roles, using the established staff access gate.
-- Keep public reading and all insert/update policies unchanged.
grant delete on public.sermons to authenticated;
create policy "Pastoral staff delete sermons" on public.sermons
  for delete to authenticated
  using ((select public.hbg_has_staff_role(array['owner','pastor'])));

commit;
