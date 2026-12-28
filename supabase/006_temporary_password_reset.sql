-- Required by the admin-reset-password Edge Function.
-- Run after the CashierHub schema and account-management migrations.
create or replace function public.complete_password_change()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in before completing the password change.';
  end if;

  update public.profiles
  set must_change_password = false,
      updated_at = now()
  where id = auth.uid();
end;
$$;

grant execute on function public.complete_password_change() to authenticated;
