-- CashierHub: create/update the hidden application-admin Supabase Auth account.
-- Run this in the SQL Editor of the same Supabase project used by CashierHub.
-- The app username "KhaledJammal" maps internally to this account.

create extension if not exists pgcrypto;

do $$
declare
  admin_email constant text := 'khaledjammal@cashierhub.local';
  admin_password constant text := '12345678';
  admin_id uuid;
  identity_id uuid;
begin
  select id into admin_id
  from auth.users
  where lower(email) = lower(admin_email)
  limit 1;

  if admin_id is null then
    admin_id := gen_random_uuid();

    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      is_super_admin,
      is_sso_user,
      is_anonymous
    )
    values (
      '00000000-0000-0000-0000-000000000000',
      admin_id,
      'authenticated',
      'authenticated',
      admin_email,
      crypt(admin_password, gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"username":"KhaledJammal","account_type":"super_admin"}'::jsonb,
      now(),
      now(),
      false,
      false,
      false
    );
  else
    update auth.users
    set encrypted_password = crypt(admin_password, gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        raw_app_meta_data = '{"provider":"email","providers":["email"]}'::jsonb,
        raw_user_meta_data = '{"username":"KhaledJammal","account_type":"super_admin"}'::jsonb,
        updated_at = now()
    where id = admin_id;
  end if;

  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = admin_id;

  select id into identity_id
  from auth.identities
  where user_id = admin_id
    and provider = 'email'
  limit 1;

  if identity_id is null then
    insert into auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    )
    values (
      gen_random_uuid(),
      admin_id,
      jsonb_build_object(
        'sub', admin_id::text,
        'email', admin_email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      admin_id::text,
      now(),
      now(),
      now()
    );
  else
    update auth.identities
    set identity_data = jsonb_build_object(
          'sub', admin_id::text,
          'email', admin_email,
          'email_verified', true,
          'phone_verified', false
        ),
        provider_id = admin_id::text,
        last_sign_in_at = now(),
        updated_at = now()
    where id = identity_id;
  end if;

  insert into public.profiles (
    id,
    organization_id,
    email,
    username,
    role,
    account_status,
    must_change_password
  )
  values (
    admin_id,
    null,
    admin_email,
    'KhaledJammal',
    'super_admin',
    'approved',
    false
  )
  on conflict (id) do update
  set email = excluded.email,
      username = excluded.username,
      organization_id = null,
      role = 'super_admin',
      account_status = 'approved',
      must_change_password = false,
      updated_at = now();
end;
$$;

select au.id,
       au.email,
       au.email_confirmed_at,
       p.role,
       p.account_status
from auth.users au
left join public.profiles p on p.id = au.id
where lower(au.email) = 'khaledjammal@cashierhub.local';
