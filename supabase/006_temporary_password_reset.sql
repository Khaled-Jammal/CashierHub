-- Run after the CashierHub schema and account-management migrations.
create or replace function public.reset_account_password(target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, auth
as $$
declare
  caller_profile public.profiles;
  target_profile public.profiles;
  temporary_password text;
begin
  select * into caller_profile
  from public.profiles
  where id = auth.uid();

  if caller_profile.id is null or caller_profile.role <> 'super_admin' or caller_profile.account_status <> 'approved' then
    raise exception 'Only the approved super admin can reset account passwords.';
  end if;

  select * into target_profile
  from public.profiles
  where id = target_user_id;

  if target_profile.id is null or nullif(trim(target_profile.email), '') is null then
    raise exception 'The selected account has no email address.';
  end if;

  temporary_password := encode(gen_random_bytes(18), 'hex') || 'aA7!';

  update auth.users
  set encrypted_password = crypt(temporary_password, gen_salt('bf')),
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = target_user_id;

  if not found then
    raise exception 'The selected Auth account was not found.';
  end if;

  update public.profiles
  set must_change_password = true,
      updated_at = now()
  where id = target_user_id;

  return jsonb_build_object(
    'temporaryPassword', temporary_password,
    'email', target_profile.email,
    'name', coalesce(nullif(target_profile.display_name, ''), nullif(target_profile.username, ''), 'User')
  );
end;
$$;

revoke all on function public.reset_account_password(uuid) from public, anon;
grant execute on function public.reset_account_password(uuid) to authenticated;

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
