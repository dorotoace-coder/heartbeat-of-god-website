-- Disposable signature contracts only. No operations on real accounts.
-- The older lookup returns a boolean and is called by the registration form.
create function public.normalize_full_name(input text) returns text
  language sql immutable as $$ select lower(trim(input)) $$;
create function public.mta_registration_composite_exists(p_email text,p_full_name text)
  returns boolean language sql security definer set search_path=public as $$
    select exists(select from public.mta_registrations
      where lower(trim(email))=lower(trim(p_email))
        and public.normalize_full_name(full_name)=public.normalize_full_name(p_full_name))
  $$;

revoke execute on function public.mta_registration_composite_exists(text,text) from public;
grant execute on function public.mta_registration_composite_exists(text,text) to anon, authenticated;

-- Deliberately refuse every financial operation. Only the signatures, caller
-- privileges and path changes are under test, never simulated payments.
do $$
declare signature text;
begin
  foreach signature in array array[
    'public.treasury_decide_expense(uuid,boolean,text)',
    'public.treasury_pay_expense(uuid,text,text)',
    'public.treasury_reverse_income(uuid,text)',
    'public.treasury_void_expense(uuid,text)'
  ] loop
    execute format('create function %s returns %s language plpgsql security definer
      set search_path=public as $stub$ begin raise exception ''Fixture only''; end $stub$',
      signature,case when signature like '%reverse_income%' then 'uuid' else 'void' end);
    execute format('revoke execute on function %s from public,anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end $$;
create function public.treasury_expense_before_insert() returns trigger
  language plpgsql security definer set search_path=public as $$begin raise exception 'Fixture only'; end$$;
revoke execute on function public.treasury_expense_before_insert() from public,anon,authenticated;
create function public.treasury_expense_guard() returns trigger
  language plpgsql as $$begin raise exception 'Fixture only'; end$$;
create function public.treasury_income_guard() returns trigger
  language plpgsql as $$begin raise exception 'Fixture only'; end$$;
