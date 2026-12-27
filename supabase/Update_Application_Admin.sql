-- CashierHub: backfill and verify the application administrator profile.
-- Create/confirm khaledjammal@cashierhub.local in Supabase Authentication
-- Users. Set password 12345678 in the dashboard; do not place it in SQL.

create extension if not exists pgcrypto;

do $$
declare
  admin_email constant text := 'khaledjammal@cashierhub.local';
  admin_id uuid;
begin
  select id
  into admin_id
  from auth.users
  where lower(email) = lower(admin_email)
  limit 1;

  if admin_id is null then
    raise exception 'Application admin Auth user not found for %. Create and confirm this hidden internal account in Authentication > Users first.', admin_email;
  end if;

  insert into public.profiles (
    id, organization_id, email, username, role, account_status,
    must_change_password
  )
  values (
    admin_id, null, admin_email, 'KhaledJammal',
    'super_admin', 'approved', false
  )
  on conflict (id) do update
  set email = excluded.email,
      username = excluded.username,
      organization_id = null,
      role = 'super_admin',
      account_status = 'approved',
      must_change_password = false,
      updated_at = now();

  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now()),
      confirmed_at = coalesce(confirmed_at, now()),
      updated_at = now()
  where id = admin_id;
end;
$$;

select au.id, au.email, au.email_confirmed_at,
       p.role, p.account_status, p.organization_id
from auth.users au
left join public.profiles p on p.id = au.id
where lower(au.email) = 'khaledjammal@cashierhub.local';
