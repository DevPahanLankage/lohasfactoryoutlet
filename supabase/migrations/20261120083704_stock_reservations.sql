begin;

-- Trusted server RPCs only: service_role, SECURITY INVOKER, fixed search_path.
-- Caller MUST validate cart ownership/guest secret before invoking reserve_stock.
-- Inventory rows serialize requests. Expired holds do not count toward availability,
-- so a missing cleanup scheduler cannot permanently strand stock.
create function public.reserve_stock(p_cart_id uuid, p_idempotency_key uuid, p_ttl_seconds integer default 900)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  cart public.carts%rowtype;
  existing public.stock_reservations%rowtype;
  item record;
  held bigint;
  reservation_id uuid;
begin
  if p_ttl_seconds is null or p_ttl_seconds < 60 or p_ttl_seconds > 1800 or p_idempotency_key is null or p_cart_id is null then
    raise exception 'Invalid reservation parameters' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select * into existing from public.stock_reservations where idempotency_key = p_idempotency_key;
  if found then
    if existing.cart_id <> p_cart_id then raise exception 'Idempotency key belongs to a different cart'; end if;
    if existing.status <> 'active' or existing.expires_at <= clock_timestamp() then raise exception 'Reservation no longer active'; end if;
    return existing.id;
  end if;
  select * into cart from public.carts where id = p_cart_id for update;
  if not found or cart.status <> 'open' or cart.expires_at <= clock_timestamp() then raise exception 'Cart unavailable'; end if;
  -- Prevent duplicate simultaneous holds for one cart, even with different keys.
  if exists (select 1 from public.stock_reservations where cart_id = p_cart_id and status = 'active' and expires_at > clock_timestamp()) then
    raise exception 'Cart already has an active reservation';
  end if;
  perform 1 from public.cart_items where cart_id = p_cart_id order by variant_id for update;
  if not found then raise exception 'Cart is empty'; end if;
  -- Lock all inventory rows in UUID order before reading reservation totals.
  perform i.variant_id from public.inventory i join public.cart_items ci on ci.variant_id = i.variant_id
    where ci.cart_id = p_cart_id order by i.variant_id for update of i;
  for item in
    select ci.variant_id, ci.quantity, i.stock_on_hand, v.is_active, p.status as product_status
    from public.cart_items ci
    join public.product_variants v on v.id = ci.variant_id
    join public.products p on p.id = v.product_id
    left join public.inventory i on i.variant_id = ci.variant_id
    where ci.cart_id = p_cart_id order by ci.variant_id
  loop
    select coalesce(sum(ri.quantity), 0) into held
      from public.stock_reservation_items ri join public.stock_reservations r on r.id = ri.reservation_id
      where ri.variant_id = item.variant_id and r.status = 'active' and r.expires_at > clock_timestamp();
    if item.stock_on_hand is null or not item.is_active or item.product_status <> 'active'
       or item.stock_on_hand - held < item.quantity then
      raise exception 'Insufficient stock' using errcode = '23514';
    end if;
  end loop;
  insert into public.stock_reservations(cart_id, idempotency_key, expires_at)
    values (p_cart_id, p_idempotency_key, clock_timestamp() + make_interval(secs => p_ttl_seconds)) returning id into reservation_id;
  insert into public.stock_reservation_items(reservation_id, variant_id, quantity)
    select reservation_id, variant_id, quantity from public.cart_items where cart_id = p_cart_id;
  return reservation_id;
end;
$$;

create function public.release_stock(p_reservation_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare r public.stock_reservations%rowtype;
begin
  select * into r from public.stock_reservations where id = p_reservation_id;
  if not found then raise exception 'Reservation not found'; end if;
  -- Follow the same cart -> reservation -> inventory lock order as checkout.
  perform 1 from public.carts where id = r.cart_id for update;
  select * into r from public.stock_reservations where id = p_reservation_id for update;
  if not found then raise exception 'Reservation not found'; end if;
  if r.status = 'consumed' then raise exception 'Consumed stock cannot be released'; end if;
  update public.stock_reservations set status = 'released' where id = p_reservation_id;
end;
$$;

create function public.consume_stock(p_reservation_id uuid, p_order_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare r public.stock_reservations%rowtype;
begin
  select * into r from public.stock_reservations where id = p_reservation_id;
  if not found then raise exception 'Reservation not found'; end if;
  perform 1 from public.carts where id = r.cart_id for update;
  select * into r from public.stock_reservations where id = p_reservation_id for update;
  if not found then raise exception 'Reservation not found'; end if;
  if r.status = 'consumed' and r.order_id = p_order_id then return; end if;
  if r.status <> 'active' or r.expires_at <= clock_timestamp() then raise exception 'Reservation expired or unavailable'; end if;
  perform 1 from public.orders o where o.id = p_order_id and o.cart_id = r.cart_id for update;
  if not found then raise exception 'Order does not match reservation cart'; end if;
  -- Exact quantities must have been snapshotted before committing reserved stock.
  if exists (
    (select variant_id, quantity from public.stock_reservation_items where reservation_id = r.id
     except select variant_id, quantity from public.order_items where order_id = p_order_id)
    union all
    (select variant_id, quantity from public.order_items where order_id = p_order_id
     except select variant_id, quantity from public.stock_reservation_items where reservation_id = r.id)
  ) then raise exception 'Order items do not match reservation'; end if;
  perform i.variant_id from public.inventory i join public.stock_reservation_items ri on ri.variant_id = i.variant_id
    where ri.reservation_id = r.id order by i.variant_id for update of i;
  if r.expires_at <= clock_timestamp() then raise exception 'Reservation expired while waiting for inventory'; end if;
  update public.stock_reservations set status = 'consumed', order_id = p_order_id where id = r.id;
  update public.inventory i set stock_on_hand = i.stock_on_hand - ri.quantity
    from public.stock_reservation_items ri where ri.reservation_id = r.id and i.variant_id = ri.variant_id;
  update public.carts set status = 'converted' where id = r.cart_id;
end;
$$;

revoke all on function public.reserve_stock(uuid, uuid, integer), public.release_stock(uuid), public.consume_stock(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_stock(uuid, uuid, integer), public.release_stock(uuid), public.consume_stock(uuid, uuid) to service_role;

-- Inventory adjustments cannot consume units currently held by another checkout.
create function private.protect_reserved_inventory() returns trigger language plpgsql set search_path = '' as $$
declare held bigint;
begin
  if tg_op = 'DELETE' then raise exception 'Inventory records must be retained; adjust stock instead'; end if;
  select coalesce(sum(ri.quantity), 0) into held
    from public.stock_reservation_items ri join public.stock_reservations r on r.id = ri.reservation_id
    where ri.variant_id = old.variant_id and r.status = 'active' and r.expires_at > clock_timestamp();
  if new.variant_id <> old.variant_id or new.stock_on_hand < held then
    raise exception 'Inventory cannot be reduced below active reservations' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.protect_reserved_inventory() from public, anon, authenticated;
create trigger protect_reserved_inventory before update or delete on public.inventory
  for each row execute function private.protect_reserved_inventory();

commit;
