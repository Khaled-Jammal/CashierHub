-- Promote the existing CashierHub owner account in Supabase.
-- Run this in Supabase SQL Editor after the CashierHub schema exists.
do $$
declare
  owner_id uuid;
begin
  select id into owner_id
  from auth.users
  where lower(email) = 'khaledjammal@cashierhub.com'
  limit 1;

  if owner_id is null then
    raise exception 'Create khaledjammal@cashierhub.com in Supabase Authentication > Users first.';
  end if;

  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now())
  where id = owner_id;

  insert into public.profiles (
    id,
    organization_id,
    email,
    username,
    role,
    account_status
  )
  select
    id,
    null,
    email,
    email,
    'super_admin',
    'approved'
  from auth.users
  where id = owner_id
  on conflict (id) do update set
    organization_id = null,
    email = excluded.email,
    username = excluded.username,
    role = 'super_admin',
    account_status = 'approved',
    updated_at = now();
end;
$$;
