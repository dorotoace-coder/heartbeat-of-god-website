-- Exercise the upgrade from coexisting staff and broad policies.
do $$
declare target text; op text;
begin
 foreach target in array array['events','sermons'] loop
  foreach op in array array['write','update','delete'] loop
   execute format('create policy %I on public.%I for %s to authenticated %s',
    'Authenticated '||op||' access for '||target,target,case when op='write' then 'insert' else op end,
    case when op='write' then 'with check (true)' else 'using (true)' end);
  end loop;
 end loop;
end $$;
create policy "Authenticated read access for inquiries" on public.inquiries for select to authenticated using(true);
create policy "Authenticated write feed reports" on public.feed_the_future_reports to authenticated using(true);
grant select,insert,update,delete on public.sermons, public.events, public.feed_the_future_reports to authenticated;
grant select on public.inquiries to authenticated;
