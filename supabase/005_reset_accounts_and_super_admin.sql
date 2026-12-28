-- DANGER: this deletes every Supabase Auth account except Khaled's account.
-- It also clears all pending/accepted invitations. Company, product, order,
-- and report data are retained.
--
-- Run in Supabase SQL Editor only after confirming the Auth user
-- khaledjammal@cashierhub.com exists under Authentication > Users.
-- New password after this script: 12345678

do $$
declare
  admin_id uuid;
begin
  select id into admin_id
  from auth.users
  where lower(email) = 'khaledjammal@cashierhub.com'
  limit 1;

  if admin_id is null then
    raise exception 'No Supabase Auth user exists for khaledjammal@cashierhub.com. Create that user in Authentication > Users first. No accounts were deleted.';
  end if;

  -- Reset the Supabase Auth password and mark the account confirmed.
  update auth.users
  set encrypted_password = crypt('12345678', gen_salt('bf')),
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = admin_id;

  -- Remove every other Auth identity. profiles rows are deleted by their FK.
  delete from auth.users
  where id <> admin_id;

  -- Remove invitations so an old invite cannot reactivate an old account.
  delete from public.invitations;

  -- Ensure Khaled has an approved, organization-independent super-admin profile.
  insert into public.profiles (
    id, organization_id, email, username, role, account_status, must_change_password
  )
  values (
    admin_id, null, 'khaledjammal@cashierhub.com', 'khaledjammal@cashierhub.com',
    'super_admin', 'approved', false
  )
  on conflict (id) do update set
    organization_id = null,
    email = excluded.email,
    username = excluded.username,
    role = 'super_admin',
    account_status = 'approved',
    must_change_password = false,
    updated_at = now();
end;
$$;
