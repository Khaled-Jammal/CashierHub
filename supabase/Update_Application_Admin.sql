-- CashierHub: update the application administrator credential.
-- Run this in Supabase Dashboard -> SQL Editor.
--
-- This changes the existing Supabase Auth user. Before running, set
-- OLD_EMAIL to the email currently used for the application admin.
-- If the admin is already khaledjammal2020@gmail.com, OLD_EMAIL and NEW_EMAIL
-- can be the same.

create extension if not exists pgcrypto;

do $$
declare
  old_email constant text := 'khaledjammal2020@gmail.com';
  new_email constant text := 'khaledjammal2020@gmail.com';
  old_password constant text := '12345678';
  new_password constant text := 'hesoyamhesoyam1';
  admin_id uuid;
  stored_password text;
begin
  select id
  into admin_id
  from auth.users
  where lower(email) = lower(old_email)
  limit 1;

  if admin_id is null then
    raise exception 'Application admin Auth user not found for %. Create this user in Authentication > Users first.', old_email;
  end if;

  select encrypted_password
  into stored_password
  from auth.users
  where id = admin_id;

  if crypt(old_password, stored_password) <> stored_password then
    raise exception 'The old password does not match this Auth user. Change OLD_PASSWORD in this script to the current password.';
  end if;

  if lower(new_email) <> lower(old_email)
     and exists (
       select 1
       from auth.users
       where lower(email) = lower(new_email)
         and id <> admin_id
     ) then
    raise exception 'New application admin email % is already used by another Auth account.', new_email;
  end if;

  update auth.users
  set email = new_email,
      encrypted_password = crypt(new_password, gen_salt('bf')),
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      confirmed_at = coalesce(confirmed_at, now()),
      updated_at = now()
  where id = admin_id;

  update public.profiles
  set email = new_email,
      username = new_email,
      role = 'super_admin',
      account_status = 'approved',
      updated_at = now()
  where id = admin_id;
end;
$$;

-- Verify the application admin after running:
-- select id, email, email_confirmed_at, role, account_status
-- from auth.users au
-- left join public.profiles p on p.id = au.id
-- where lower(au.email) = 'khaledjammal2020@gmail.com';
