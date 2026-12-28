-- CashierHub cloud account deletion and currency-aware checkout.
-- Paste this into Supabase SQL Editor after the existing schema is installed.

create or replace function public.delete_account(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_profile public.profiles;
  target_profile public.profiles;
  target_organization_id uuid;
begin
  select * into caller_profile
  from public.profiles
  where id = auth.uid();

  if caller_profile.id is null then
    raise exception 'Signed-in profile was not found.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'You cannot delete your own signed-in account.';
  end if;

  select * into target_profile
  from public.profiles
  where id = target_user_id;

  if target_profile.id is null then
    raise exception 'Account was not found.';
  end if;

  if caller_profile.role <> 'super_admin'
     and not (
       caller_profile.role = 'company_admin'
       and target_profile.role = 'worker'
       and target_profile.organization_id = caller_profile.organization_id
     ) then
    raise exception 'You do not have permission to delete this account.';
  end if;

  if target_profile.role = 'company_admin' then
    target_organization_id := target_profile.organization_id;
    if target_organization_id is null then
      raise exception 'Company organization was not found.';
    end if;
    delete from auth.users
    where id in (
      select id from public.profiles
      where organization_id = target_organization_id
    );
    delete from public.organizations where id = target_organization_id;
  else
    delete from auth.users where id = target_user_id;
    if not found then
      raise exception 'Authentication account was not found.';
    end if;
  end if;
end;
$$;

revoke all on function public.delete_account(uuid) from public;
grant execute on function public.delete_account(uuid) to authenticated;

create or replace function public.review_account(
  target_user_id uuid,
  decision text,
  starts_at timestamptz default null,
  ends_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_profile public.profiles;
begin
  if not public.is_super_admin() then
    raise exception 'Only the application super admin can review accounts.';
  end if;
  if decision not in ('approved', 'rejected') then
    raise exception 'Choose approved or rejected.';
  end if;

  select * into target_profile
  from public.profiles
  where id = target_user_id;
  if target_profile.id is null then
    raise exception 'Account was not found.';
  end if;

  if target_profile.role = 'company_admin' and decision = 'approved' then
    if starts_at is null or ends_at is null then
      raise exception 'Choose a subscription start and end date.';
    end if;
    perform public.approve_company(target_user_id, starts_at, ends_at);
    return;
  end if;

  if target_profile.role = 'worker' and decision = 'approved'
     and target_profile.organization_id is null then
    raise exception 'Workers must be invited to a company before approval.';
  end if;

  update public.profiles
  set account_status = decision, updated_at = now()
  where id = target_user_id;

  if target_profile.role = 'company_admin' and decision = 'rejected' then
    update public.subscriptions
    set status = 'disabled', updated_at = now()
    where organization_id = target_profile.organization_id;
  end if;
end;
$$;

revoke all on function public.review_account(uuid, text, timestamptz, timestamptz) from public;
grant execute on function public.review_account(uuid, text, timestamptz, timestamptz) to authenticated;

create or replace function public.checkout_order(
  p_items jsonb,
  p_currency text,
  p_payment_method text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller public.profiles;
  item record;
  product public.products;
  selected_price numeric(18,2);
  order_id bigint;
  order_total numeric(18,2) := 0;
  total_usd numeric(18,2) := 0;
  total_lbp numeric(18,2) := 0;
  has_lbp boolean := true;
  receipt_items jsonb := '[]'::jsonb;
begin
  select * into caller
  from public.profiles
  where id = auth.uid();

  if caller.id is null
     or caller.organization_id is null
     or caller.account_status <> 'approved' then
    raise exception 'Account is not active.';
  end if;
  if p_currency not in ('USD', 'LB') then
    raise exception 'Choose USD or LB currency.';
  end if;
  if p_payment_method not in ('Cash', 'Card', 'Mobile') then
    raise exception 'Choose a valid payment method.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product before charging.';
  end if;

  insert into public.orders(organization_id, user_id, total, currency, payment_method, status)
  values (caller.organization_id, caller.id, 0, p_currency, p_payment_method, 'completed')
  returning id into order_id;

  for item in
    select (value->>'id')::bigint as id,
           (value->>'quantity')::integer as quantity
    from jsonb_array_elements(p_items)
  loop
    if item.quantity is null or item.quantity < 1 then
      raise exception 'Invalid quantity.';
    end if;

    select * into product
    from public.products
    where id = item.id
      and organization_id = caller.organization_id
      and is_active = true
    for update;

    if product.id is null then
      raise exception 'Product not found.';
    end if;
    if product.stock_tracked and product.stock < item.quantity then
      raise exception 'Insufficient stock for %.', product.name;
    end if;

    selected_price := case when p_currency = 'USD' then product.price else round(product.price_lbp) end;
    if selected_price is null then
      raise exception 'Set a % price for % before charging.', p_currency, product.name;
    end if;

    if product.stock_tracked then
      update public.products
      set stock = stock - item.quantity, updated_at = now()
      where id = product.id;
    end if;

    insert into public.order_items(
      organization_id, order_id, product_id, product_name, quantity, price
    ) values (
      caller.organization_id, order_id, product.id, product.name, item.quantity, selected_price
    );
    order_total := order_total + selected_price * item.quantity;
    total_usd := total_usd + product.price * item.quantity;
    if product.price_lbp is not null then
      total_lbp := total_lbp + round(product.price_lbp) * item.quantity;
    else
      has_lbp := false;
    end if;
    receipt_items := receipt_items || jsonb_build_array(jsonb_build_object(
      'id', product.id,
      'name', product.name,
      'quantity', item.quantity,
      'price', selected_price
    ));
  end loop;

  update public.orders
  set total = order_total, updated_at = now()
  where id = order_id;

  return jsonb_build_object(
    'receipt', jsonb_build_object(
      'id', order_id,
      'total', order_total,
      'currency', p_currency,
      'paymentMethod', p_payment_method,
      'createdAt', now(),
      'items', receipt_items,
      'totals', jsonb_build_object(
        'USD', total_usd,
        'LB', case when has_lbp then total_lbp else null end
      )
    ),
    'products', '[]'::jsonb,
    'orders', '[]'::jsonb
  );
end;
$$;

revoke all on function public.checkout_order(jsonb, text, text) from public;
grant execute on function public.checkout_order(jsonb, text, text) to authenticated;
