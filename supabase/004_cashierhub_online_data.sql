-- Complete the online data path for CashierHub.
-- Run after CashierHub_Supabase.sql and 003_cashierhub_account_deletion_and_checkout.sql.

-- Keep all company product photos in Supabase Storage. The public bucket is
-- readable by product-card clients; only company administrators can write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Link an already-created pending worker account when a company invites it.
create or replace function public.invite_worker(worker_email text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller public.profiles;
  invitation_id bigint;
  linked_user_id uuid;
begin
  select * into caller from public.profiles where id = auth.uid();
  if caller.id is null or caller.role <> 'company_admin' or caller.account_status <> 'approved' then
    raise exception 'Only an active company administrator can invite workers.';
  end if;
  if nullif(trim(worker_email), '') is null then
    raise exception 'Worker email is required.';
  end if;

  insert into public.invitations(organization_id, email, invited_by)
  values (caller.organization_id, lower(trim(worker_email)), auth.uid())
  on conflict (organization_id, email) do update
    set status = 'pending', invited_by = auth.uid(), accepted_at = null
  returning id into invitation_id;

  select id into linked_user_id
  from public.profiles
  where lower(email) = lower(trim(worker_email))
    and role = 'worker'
    and account_status = 'pending'
    and organization_id is null
  limit 1;

  if linked_user_id is not null then
    update public.profiles
    set organization_id = caller.organization_id, account_status = 'approved', updated_at = now()
    where id = linked_user_id;
    update public.invitations
    set status = 'accepted', accepted_at = now()
    where id = invitation_id;
  end if;
  return invitation_id;
end;
$$;

revoke all on function public.invite_worker(text) from public;
grant execute on function public.invite_worker(text) to authenticated;

drop policy if exists "CashierHub product images insert" on storage.objects;
create policy "CashierHub product images insert"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_org_id()::text
  and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved'
);

drop policy if exists "CashierHub product images update" on storage.objects;
create policy "CashierHub product images update"
on storage.objects for update to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_org_id()::text
  and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved'
)
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_org_id()::text
  and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved'
);

drop policy if exists "CashierHub product images delete" on storage.objects;
create policy "CashierHub product images delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = public.current_org_id()::text
  and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved'
);

-- Use read-only table access for catalog and sale history. Mutations go through
-- role-checked policies or SECURITY DEFINER checkout/archive functions.
drop policy if exists "org categories" on public.categories;
drop policy if exists "org categories read" on public.categories;
drop policy if exists "company admin categories insert" on public.categories;
drop policy if exists "company admin categories update" on public.categories;
drop policy if exists "company admin categories delete" on public.categories;
create policy "org categories read" on public.categories for select
using (public.is_super_admin() or organization_id = public.current_org_id());
create policy "company admin categories insert" on public.categories for insert
with check (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved');
create policy "company admin categories update" on public.categories for update
using (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved')
with check (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved');
create policy "company admin categories delete" on public.categories for delete
using (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved');

drop policy if exists "org products" on public.products;
drop policy if exists "org products read" on public.products;
drop policy if exists "company admin products insert" on public.products;
drop policy if exists "company admin products update" on public.products;
drop policy if exists "company admin products delete" on public.products;
create policy "org products read" on public.products for select
using (public.is_super_admin() or organization_id = public.current_org_id());
create policy "company admin products insert" on public.products for insert
with check (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved');
create policy "company admin products update" on public.products for update
using (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved')
with check (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved');
create policy "company admin products delete" on public.products for delete
using (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved');

drop policy if exists "org orders" on public.orders;
drop policy if exists "org orders read" on public.orders;
create policy "org orders read" on public.orders for select
using (public.is_super_admin() or organization_id = public.current_org_id());
drop policy if exists "org order items" on public.order_items;
drop policy if exists "org order items read" on public.order_items;
create policy "org order items read" on public.order_items for select
using (public.is_super_admin() or organization_id = public.current_org_id());

drop policy if exists "org settings" on public.settings;
drop policy if exists "org settings read" on public.settings;
drop policy if exists "company admin settings insert" on public.settings;
drop policy if exists "company admin settings update" on public.settings;
drop policy if exists "company admin settings delete" on public.settings;
drop policy if exists "company setting insert" on public.settings;
drop policy if exists "company setting update" on public.settings;
drop policy if exists "company setting delete" on public.settings;
create policy "org settings read" on public.settings for select
using (public.is_super_admin() or organization_id = public.current_org_id());
create policy "company setting insert" on public.settings for insert
with check (
  organization_id = public.current_org_id()
  and (public.current_profile()).account_status = 'approved'
  and (
    (public.current_profile()).role = 'company_admin'
    or ((public.current_profile()).role = 'worker' and setting_key in ('currency', 'theme', 'sound'))
  )
);
create policy "company setting update" on public.settings for update
using (
  organization_id = public.current_org_id()
  and (public.current_profile()).account_status = 'approved'
  and (
    (public.current_profile()).role = 'company_admin'
    or ((public.current_profile()).role = 'worker' and setting_key in ('currency', 'theme', 'sound'))
  )
)
with check (
  organization_id = public.current_org_id()
  and (public.current_profile()).account_status = 'approved'
  and (
    (public.current_profile()).role = 'company_admin'
    or ((public.current_profile()).role = 'worker' and setting_key in ('currency', 'theme', 'sound'))
  )
);
create policy "company setting delete" on public.settings for delete
using (organization_id = public.current_org_id() and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved');

drop policy if exists "org invitations" on public.invitations;
drop policy if exists "company admin invitations read" on public.invitations;
create policy "company admin invitations read" on public.invitations for select
using (public.is_super_admin() or (
  organization_id = public.current_org_id()
  and (public.current_profile()).role = 'company_admin' and (public.current_profile()).account_status = 'approved'
));

create or replace function public.archive_order(target_order_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare caller public.profiles;
begin
  select * into caller from public.profiles where id = auth.uid();
  if caller.id is null or caller.organization_id is null or caller.account_status <> 'approved' then
    raise exception 'Account is not active.';
  end if;
  update public.orders set archived = true, updated_at = now()
  where id = target_order_id and organization_id = caller.organization_id and status = 'completed';
  if not found then raise exception 'Completed order was not found.'; end if;
end;
$$;

create or replace function public.delete_archived_order(target_order_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare caller public.profiles;
begin
  select * into caller from public.profiles where id = auth.uid();
  if caller.id is null or caller.role <> 'company_admin' or caller.account_status <> 'approved' then
    raise exception 'Administrator access is required.';
  end if;
  delete from public.orders
  where id = target_order_id and organization_id = caller.organization_id and archived = true;
  if not found then raise exception 'Archived order was not found.'; end if;
end;
$$;

revoke all on function public.archive_order(bigint) from public;
grant execute on function public.archive_order(bigint) to authenticated;
revoke all on function public.delete_archived_order(bigint) from public;
grant execute on function public.delete_archived_order(bigint) to authenticated;
