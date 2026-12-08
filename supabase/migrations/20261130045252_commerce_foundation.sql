begin;
alter table public.carts add column revision integer not null default 1,
  add column notice text;
alter table public.cart_items add column observed_unit_price public.money_amount;
alter table public.store_settings add column default_delivery_fee public.money_amount not null default 400,
  add column pickup_instructions text not null default '',
  add column reservation_seconds integer not null default 900 check(reservation_seconds between 60 and 1800);
alter table public.orders add column fulfilment_method text not null default 'delivery' check(fulfilment_method in ('pickup','delivery')),
  add column seller_snapshot jsonb not null default '{}'::jsonb,
  add column reservation_expires_at timestamptz;
alter table public.order_items add column brand_name text,
  add column regular_unit_price public.money_amount;
alter table public.payment_transactions add column redirect_url text,
  add column initiation_lease_until timestamptz,
  add column review_required boolean not null default false;
create table private.commerce_rate_limits(
  scope text not null, key_hash text not null check(key_hash ~ '^[a-f0-9]{64}$'),
  window_start timestamptz not null, attempts integer not null default 1,
  primary key(scope,key_hash,window_start)
);
create table private.order_notifications(
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
  event_key text not null, created_at timestamptz not null default now(), acknowledged_at timestamptz,
  unique(order_id,event_key)
);
alter table private.commerce_rate_limits enable row level security;
alter table private.order_notifications enable row level security;
revoke all on private.commerce_rate_limits,private.order_notifications from public,anon,authenticated;
grant select,insert,update,delete on private.commerce_rate_limits to service_role;
grant select,insert,update on private.order_notifications to service_role;
create index commerce_notifications_pending_idx on private.order_notifications(created_at desc) where acknowledged_at is null;
create index commerce_orders_expiry_idx on public.orders(reservation_expires_at) where payment_status in ('unpaid','pending') and order_status='pending';

create function public.commerce_rate_limit(p_scope text,p_key_hash text,p_limit integer,p_seconds integer) returns boolean
language plpgsql security invoker set search_path='' as $$
declare bucket timestamptz; count_now integer; begin
 if p_limit not between 1 and 1000 or p_seconds not between 1 and 86400 or length(p_scope)>80 then raise exception 'INVALID_INPUT'; end if;
 bucket:=to_timestamp(floor(extract(epoch from clock_timestamp())/p_seconds)*p_seconds);
 insert into private.commerce_rate_limits(scope,key_hash,window_start) values(p_scope,p_key_hash,bucket)
 on conflict(scope,key_hash,window_start) do update set attempts=commerce_rate_limits.attempts+1 returning attempts into count_now;
 delete from private.commerce_rate_limits where window_start<now()-interval '2 days';
 return count_now<=p_limit;
end $$;

create function private.commerce_assert_cart(p_cart_id uuid,p_user_id uuid,p_guest_hash text) returns void
language plpgsql stable security invoker set search_path='' as $$ begin
 if not exists(select 1 from public.carts c where c.id=p_cart_id and
   ((p_user_id is not null and c.user_id=p_user_id) or (c.user_id is null and c.guest_token_hash=p_guest_hash and p_guest_hash ~ '^[a-f0-9]{64}$')))
 then raise exception 'ACCESS_DENIED' using errcode='42501'; end if;
end $$;

create function private.commerce_cart_data(p_cart_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with items as (
  select ci.variant_id,ci.quantity,ci.observed_unit_price,p.id as product_id,p.slug,p.name,c.name as colour,s.name as size,
    coalesce(v.price_override,p.discounted_price,p.base_price) as unit_price,
    coalesce(v.price_override,p.base_price) as regular_price,
    (p.status='active' and v.is_active) as published,
    greatest(coalesce(i.stock_on_hand,0)-coalesce((select sum(ri.quantity) from public.stock_reservation_items ri
      join public.stock_reservations r on r.id=ri.reservation_id where ri.variant_id=v.id and r.status='active'
        and r.expires_at>clock_timestamp() and r.cart_id<>p_cart_id),0),0)::integer as available,
    (select im.id from public.product_images im where im.product_id=p.id and (im.colour_id=c.id or im.colour_id is null)
      order by (im.colour_id=c.id) desc,im.is_main desc,im.sort_order,im.id limit 1) as image_id
  from public.cart_items ci join public.product_variants v on v.id=ci.variant_id join public.products p on p.id=v.product_id
   join public.product_colours c on c.id=v.colour_id join public.sizes s on s.id=v.size_id
   left join public.inventory i on i.variant_id=v.id where ci.cart_id=p_cart_id
 ) select jsonb_build_object('id',ca.id,'revision',ca.revision,'notice',ca.notice,'count',coalesce((select sum(quantity) from items),0),
  'items',coalesce((select jsonb_agg(jsonb_build_object('variant_id',variant_id,'product_id',product_id,'slug',slug,'name',name,'colour',colour,'size',size,
    'image_id',case when published then image_id else null end,'quantity',quantity,'unit_price',unit_price::text,'regular_price',regular_price::text,
    'line_total',(quantity*unit_price)::numeric(12,2)::text,'available',case when published then available else 0 end,
    'issue',case when not published then 'unavailable' when quantity>available then 'insufficient_stock'
      when observed_unit_price is null or observed_unit_price<>unit_price then 'price_changed' else null end)
    order by name,variant_id) from items),'[]'::jsonb),
  'subtotal',coalesce((select sum(quantity*unit_price)::numeric(12,2)::text from items),'0.00'),
  'pending_order',(select o.id from public.orders o where o.cart_id=ca.id and o.order_status='pending' and o.payment_status in ('unpaid','pending') limit 1))
 from public.carts ca where ca.id=p_cart_id;
$$;

create function public.commerce_cart(p_user_id uuid default null,p_guest_hash text default null) returns jsonb
language sql stable security invoker set search_path='' as $$
 select private.commerce_cart_data(c.id) from public.carts c where c.status='open' and c.expires_at>clock_timestamp()
 and ((p_user_id is not null and c.user_id=p_user_id) or(p_user_id is null and c.user_id is null and c.guest_token_hash=p_guest_hash))
 order by c.created_at desc limit 1;
$$;

create function public.commerce_mutate_cart(p_new_guest_hash text,p_action text,p_user_id uuid default null,p_guest_hash text default null,
 p_variant_id uuid default null,p_quantity integer default 1,p_previous_variant_id uuid default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare cid uuid; source_id uuid; old public.carts%rowtype; guest public.carts%rowtype; q integer; price public.money_amount; stock bigint; pid uuid; rotated boolean:=false;
begin
 if p_action not in ('resolve','add','set','remove','change','accept_prices') or p_quantity not between 0 and 100
   or p_new_guest_hash is null or p_new_guest_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended('cart:'||coalesce(p_user_id::text,p_guest_hash,p_new_guest_hash),0));
 if p_user_id is not null then
   select * into old from public.carts where user_id=p_user_id and status='open' for update;
 else
   select * into old from public.carts where user_id is null and guest_token_hash=p_guest_hash for update;
 end if;
 if old.id is not null and (old.status<>'open' or old.expires_at<=clock_timestamp()) then
   if old.status='open' then update public.carts set status='abandoned' where id=old.id; end if;
   if old.status='abandoned' or old.expires_at<=clock_timestamp() then source_id:=old.id; end if;
   old.id:=null;
 end if;
 if old.id is null then
   if p_user_id is not null then
     select recent.id into source_id from (select id,status from public.carts where user_id=p_user_id order by created_at desc limit 1) recent where recent.status='abandoned';
   end if;
   insert into public.carts(user_id,guest_token_hash) values(p_user_id,case when p_user_id is null then p_new_guest_hash else null end) returning id into cid;
   rotated:=true;
   if source_id is not null then insert into public.cart_items(cart_id,variant_id,quantity,observed_unit_price)
     select cid,variant_id,quantity,observed_unit_price from public.cart_items where cart_id=source_id; end if;
 else cid:=old.id; end if;
 if p_user_id is not null and p_guest_hash is not null then
   select * into guest from public.carts where user_id is null and guest_token_hash=p_guest_hash and status='open' and expires_at>clock_timestamp() for update;
   if guest.id is not null and guest.id<>cid then
     if exists(select 1 from public.orders where cart_id in (cid,guest.id)) then raise exception 'CART_LOCKED'; end if;
     insert into public.cart_items(cart_id,variant_id,quantity,observed_unit_price)
       select cid,variant_id,quantity,observed_unit_price from public.cart_items where cart_id=guest.id
       on conflict(cart_id,variant_id) do update set quantity=least(100,cart_items.quantity+excluded.quantity);
     update public.carts set status='abandoned' where id=guest.id;
     update public.carts set notice='Your guest and account bags were combined. Review quantities (maximum 100 per variant) and current prices.' where id=cid;
   end if;
 end if;
 if p_action<>'resolve' and exists(select 1 from public.orders where cart_id=cid) then raise exception 'CART_LOCKED'; end if;
 if p_action='accept_prices' then
   update public.cart_items ci set observed_unit_price=coalesce(v.price_override,p.discounted_price,p.base_price)
     from public.product_variants v join public.products p on p.id=v.product_id where ci.cart_id=cid and ci.variant_id=v.id;
 elsif p_action='remove' or (p_action='set' and p_quantity=0) then
   delete from public.cart_items where cart_id=cid and variant_id=p_variant_id;
 elsif p_action in ('add','set','change') then
   select p.id into pid from public.product_variants v join public.products p on p.id=v.product_id where v.id=p_variant_id;
   perform 1 from public.products where id=pid for share;
   select coalesce(v.price_override,p.discounted_price,p.base_price),
     greatest(coalesce(i.stock_on_hand,0)-coalesce((select sum(ri.quantity) from public.stock_reservation_items ri join public.stock_reservations r on r.id=ri.reservation_id
       where ri.variant_id=v.id and r.status='active' and r.expires_at>clock_timestamp()),0),0)
     into price,stock from public.product_variants v join public.products p on p.id=v.product_id left join public.inventory i on i.variant_id=v.id
     where v.id=p_variant_id and v.is_active and p.status='active';
   if not found or p_quantity<1 then raise exception 'VARIANT_UNAVAILABLE'; end if;
   q:=p_quantity;
   if p_action='add' then q:=q+coalesce((select quantity from public.cart_items where cart_id=cid and variant_id=p_variant_id),0); end if;
   if p_action='change' then
     if not exists(select 1 from public.cart_items where cart_id=cid and variant_id=p_previous_variant_id) then raise exception 'NOT_FOUND'; end if;
     if p_previous_variant_id<>p_variant_id then q:=q+coalesce((select quantity from public.cart_items where cart_id=cid and variant_id=p_variant_id),0); end if;
   end if;
   if q>100 or q>stock then raise exception 'INSUFFICIENT_STOCK'; end if;
   if p_action='change' then delete from public.cart_items where cart_id=cid and variant_id=p_previous_variant_id; end if;
   insert into public.cart_items(cart_id,variant_id,quantity,observed_unit_price) values(cid,p_variant_id,q,price)
     on conflict(cart_id,variant_id) do update set quantity=excluded.quantity,observed_unit_price=excluded.observed_unit_price;
 end if;
 if (select count(*) from public.cart_items where cart_id=cid)>50 then raise exception 'CART_LIMIT'; end if;
 update public.carts set revision=revision+1 where id=cid;
 return jsonb_build_object('cart',private.commerce_cart_data(cid),'rotated',rotated);
end $$;

create function public.commerce_configuration() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('delivery_fee',default_delivery_fee::text,'pickup_instructions',pickup_instructions,'reservation_seconds',reservation_seconds,
   'zones',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'districts',districts,'fee',fee::text,'free_over',free_over::text) order by name)
     from public.delivery_zones where is_active),'[]'::jsonb)) from public.store_settings where id;
$$;

create function public.commerce_quote(p_cart_id uuid,p_fulfilment jsonb,p_user_id uuid default null,p_guest_hash text default null,p_code text default '') returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare bag jsonb; method text:=p_fulfilment->>'method'; district text:=p_fulfilment->>'district'; fee numeric(12,2); subtotal numeric(12,2); discount numeric(12,2):=0; eligible numeric(12,2); promotion public.promotions%rowtype; zone public.delivery_zones%rowtype; result jsonb;
begin
 perform private.commerce_assert_cart(p_cart_id,p_user_id,p_guest_hash);
 if method not in ('pickup','delivery') or method is null then raise exception 'INVALID_FULFILMENT'; end if;
 bag:=private.commerce_cart_data(p_cart_id);subtotal:=(bag->>'subtotal')::numeric;
 if jsonb_array_length(bag->'items')=0 then raise exception 'EMPTY_CART'; end if;
 if exists(select 1 from jsonb_array_elements(bag->'items') x where x->>'issue' is not null) then raise exception 'CART_REVIEW_REQUIRED'; end if;
 if method='pickup' then fee:=0;
 else
   if length(trim(coalesce(district,''))) not between 1 and 100 then raise exception 'INVALID_ADDRESS'; end if;
   select * into zone from public.delivery_zones z where is_active and exists(select 1 from unnest(z.districts) d where lower(d)=lower(district))
     order by cardinality(districts),id limit 1;
   if zone.id is not null then fee:=case when zone.free_over is not null and subtotal>=zone.free_over then 0 else zone.fee end;
   else select default_delivery_fee into fee from public.store_settings where id; end if;
 end if;
 if coalesce(p_code,'')<>'' then
   select * into promotion from public.promotions where code=upper(trim(p_code)) and is_active and starts_at<=clock_timestamp() and ends_at>clock_timestamp();
   if not found or subtotal<promotion.minimum_subtotal then raise exception 'INVALID_PROMOTION'; end if;
   if promotion.max_redemptions is not null and (select count(*) from public.order_discounts od join public.orders o on o.id=od.order_id
     where od.promotion_id=promotion.id and o.order_status not in ('cancelled','rejected') and (o.payment_status='paid' or o.reservation_expires_at>clock_timestamp()))>=promotion.max_redemptions then raise exception 'PROMOTION_EXHAUSTED'; end if;
   select coalesce(sum(ci.quantity*coalesce(v.price_override,p.discounted_price,p.base_price)),0) into eligible
     from public.cart_items ci join public.product_variants v on v.id=ci.variant_id join public.products p on p.id=v.product_id where ci.cart_id=p_cart_id
     and (not exists(select 1 from public.promotion_products where promotion_id=promotion.id) or exists(select 1 from public.promotion_products pp where pp.promotion_id=promotion.id and pp.product_id=p.id));
   discount:=least(eligible,case when promotion.kind='fixed' then promotion.fixed_amount else round(eligible*promotion.percentage/100,2) end);
   if promotion.maximum_discount is not null then discount:=least(discount,promotion.maximum_discount); end if;
 end if;
 if subtotal-discount+fee<=0 then raise exception 'INVALID_TOTAL'; end if;
 result:=jsonb_build_object('cart',bag,'subtotal',subtotal::text,'discount_total',discount::text,'delivery_fee',fee::text,
  'grand_total',(subtotal-discount+fee)::numeric(12,2)::text,'promotion_id',promotion.id,'promotion_code',promotion.code,
  'zone_id',zone.id,'zone_name',case when method='pickup' then 'Store pickup' else coalesce(zone.name,'Islandwide delivery') end,
  'fulfilment',p_fulfilment);
 -- Availability is revalidated under inventory locks, not used as a financial
 -- acknowledgement. A change from two available to one must not reject an
 -- otherwise identical one-unit quote; zero stock still fails above.
 return result||jsonb_build_object('quote_key',md5(((result-'cart')||jsonb_build_object('cart',(bag-'items')||jsonb_build_object('items',
   (select jsonb_agg(x-'available' order by x->>'variant_id') from jsonb_array_elements(bag->'items') x))))::text));
end $$;

create function private.commerce_assert_order(p_order_id uuid,p_user_id uuid,p_token_hash text) returns void
language plpgsql stable security invoker set search_path='' as $$ begin
 if not exists(select 1 from public.orders o where o.id=p_order_id and
   ((p_user_id is not null and o.user_id=p_user_id) or (o.user_id is null and exists(select 1 from private.order_access_tokens t where t.order_id=o.id
     and t.token_hash=p_token_hash and t.revoked_at is null and t.expires_at>clock_timestamp()))))
 then raise exception 'ACCESS_DENIED' using errcode='42501'; end if;
end $$;

create function private.commerce_order_data(p_order_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',o.id,'order_number',o.order_number,'order_status',o.order_status,'payment_status',o.payment_status,
  'customer_name',o.customer_name,'email',o.email,'phone',o.phone,'fulfilment_method',o.fulfilment_method,'shipping_address',o.shipping_address,
  'seller',o.seller_snapshot,'placed_at',o.placed_at,'subtotal',o.subtotal::text,'discount_total',o.discount_total::text,
  'delivery_fee',o.delivery_fee::text,'tax_total',o.tax_total::text,'grand_total',o.grand_total::text,'reservation_expires_at',o.reservation_expires_at,
  'items',coalesce((select jsonb_agg(jsonb_build_object('product_name',i.product_name,'brand_name',i.brand_name,'colour_name',i.colour_name,'size_name',i.size_name,
    'sku',i.sku,'quantity',i.quantity,'unit_price',i.unit_price::text,'regular_unit_price',coalesce(i.regular_unit_price,i.unit_price)::text,
    'discount_total',i.discount_total::text,'line_total',i.line_total::text) order by i.id) from public.order_items i where i.order_id=o.id),'[]'::jsonb),
  'payment',(select jsonb_build_object('id',p.id,'provider',p.provider,'reference',p.provider_reference,'status',p.status,'review_required',p.review_required,
    'redirect_url',case when p.status='pending' and o.order_status='pending' and o.reservation_expires_at>clock_timestamp() then p.redirect_url else null end)
    from public.payment_transactions p where p.order_id=o.id order by created_at desc limit 1),
  'reservation',(select jsonb_build_object('status',case when r.status='active' and r.expires_at<=clock_timestamp() then 'expired' else r.status::text end,
    'expires_at',r.expires_at) from public.stock_reservations r where r.order_id=o.id),
  'invoice',(select jsonb_build_object('id',i.id,'invoice_number',i.invoice_number,'issued_at',i.issued_at) from public.invoices i where i.order_id=o.id))
 from public.orders o where o.id=p_order_id;
$$;

create function public.commerce_order(p_order_id uuid,p_user_id uuid default null,p_token_hash text default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$ begin
 perform private.commerce_assert_order(p_order_id,p_user_id,p_token_hash);
 return private.commerce_order_data(p_order_id);
end $$;

create function public.commerce_checkout(p_cart_id uuid,p_checkout_key uuid,p_expected_quote text,
 p_customer jsonb,p_fulfilment jsonb,p_code text,p_provider text,p_order_token_hash text,p_user_id uuid default null,p_guest_hash text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare existing public.orders%rowtype; quote jsonb; reservation uuid; oid uuid; deadline timestamptz; settings public.store_settings%rowtype;
begin
 if p_checkout_key is null or p_provider is null or p_order_token_hash is null or p_provider !~ '^[a-z][a-z0-9_-]{0,49}$' or p_order_token_hash !~ '^[a-f0-9]{64}$'
   or length(trim(coalesce(p_customer->>'full_name',''))) not between 2 and 200
   or length(coalesce(p_customer->>'email','')) not between 3 and 254 or p_customer->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
   or p_customer->>'phone' !~ '^\+?[0-9 ()-]{9,24}$' then raise exception 'INVALID_CUSTOMER'; end if;
 if p_fulfilment->>'method' not in ('pickup','delivery') or p_fulfilment->>'method' is null then raise exception 'INVALID_FULFILMENT'; end if;
 if p_fulfilment->>'method'='delivery' and (length(trim(coalesce(p_fulfilment->>'line1',''))) not between 3 and 300
   or length(trim(coalesce(p_fulfilment->>'city',''))) not between 1 and 100 or length(trim(coalesce(p_fulfilment->>'district',''))) not between 1 and 100
   or length(coalesce(p_fulfilment->>'line2',''))>300 or length(coalesce(p_fulfilment->>'postal_code',''))>20
   or length(coalesce(p_fulfilment->>'instructions',''))>1000) then raise exception 'INVALID_ADDRESS'; end if;
 perform private.commerce_assert_cart(p_cart_id,p_user_id,p_guest_hash);
 perform pg_advisory_xact_lock(hashtextextended('checkout:'||p_checkout_key::text,0));
 perform 1 from public.carts where id=p_cart_id for update;
 select * into existing from public.orders where checkout_key=p_checkout_key;
 if found then
   if existing.cart_id<>p_cart_id then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
   return private.commerce_order_data(existing.id);
 end if;
 if not exists(select 1 from public.carts where id=p_cart_id and status='open' and expires_at>clock_timestamp()) then raise exception 'CART_EXPIRED'; end if;
 if exists(select 1 from public.orders where cart_id=p_cart_id) then raise exception 'CART_LOCKED'; end if;
 -- Match admin product -> inventory -> variant lock order. Row locks protect
 -- publication/price snapshots while reserve_stock serializes stock allocation.
 perform p.id from public.products p where exists(select 1 from public.cart_items ci join public.product_variants v on v.id=ci.variant_id where ci.cart_id=p_cart_id and v.product_id=p.id) order by p.id for share;
 perform i.variant_id from public.inventory i join public.cart_items ci on ci.variant_id=i.variant_id where ci.cart_id=p_cart_id order by i.variant_id for update of i;
 perform v.id from public.product_variants v join public.cart_items ci on ci.variant_id=v.id where ci.cart_id=p_cart_id order by v.id for share of v;
 select * into settings from public.store_settings where id for share;
 perform z.id from public.delivery_zones z where is_active order by z.id for share;
 if coalesce(p_code,'')<>'' then perform id from public.promotions where code=upper(trim(p_code)) for update; end if;
 quote:=public.commerce_quote(p_cart_id,jsonb_build_object('method',p_fulfilment->>'method','district',coalesce(p_fulfilment->>'district','')),p_user_id,p_guest_hash,p_code);
 if quote->>'quote_key' is distinct from p_expected_quote then raise exception 'QUOTE_CHANGED'; end if;
 reservation:=public.reserve_stock(p_cart_id,p_checkout_key,settings.reservation_seconds);
 select expires_at into deadline from public.stock_reservations where id=reservation;
 insert into public.orders(checkout_key,user_id,cart_id,email,customer_name,phone,shipping_address,fulfilment_method,seller_snapshot,reservation_expires_at,
   delivery_zone_id,delivery_zone_name,subtotal,discount_total,delivery_fee,grand_total,payment_status)
 values(p_checkout_key,p_user_id,p_cart_id,lower(p_customer->>'email'),trim(p_customer->>'full_name'),p_customer->>'phone',
   case when p_fulfilment->>'method'='pickup' then jsonb_build_object('method','pickup','location',settings.address,'instructions',settings.pickup_instructions) else p_fulfilment end,
   p_fulfilment->>'method',jsonb_build_object('business_name',settings.business_name,'address',settings.address,'phone',settings.phone,'email',settings.email),deadline,
   (quote->>'zone_id')::uuid,quote->>'zone_name',(quote->>'subtotal')::numeric,(quote->>'discount_total')::numeric,(quote->>'delivery_fee')::numeric,(quote->>'grand_total')::numeric,'pending') returning id into oid;
 with priced as (
   select v.id,v.sku,p.name,c.name as colour,s.name as size,b.name as brand,ci.quantity,
     coalesce(v.price_override,p.discounted_price,p.base_price) as unit_price,coalesce(v.price_override,p.base_price) as regular_price,
     (quote->>'promotion_id' is not null and (not exists(select 1 from public.promotion_products where promotion_id=(quote->>'promotion_id')::uuid)
       or exists(select 1 from public.promotion_products pp where pp.promotion_id=(quote->>'promotion_id')::uuid and pp.product_id=p.id))) as eligible
   from public.cart_items ci join public.product_variants v on v.id=ci.variant_id join public.products p on p.id=v.product_id
     join public.product_colours c on c.id=v.colour_id join public.sizes s on s.id=v.size_id left join public.brands b on b.id=p.brand_id where ci.cart_id=p_cart_id
 ), running as (
   select *,sum(case when eligible then quantity*unit_price else 0 end) over(order by id) as cumulative,
    sum(case when eligible then quantity*unit_price else 0 end) over() as eligible_total from priced
 ), allocated as (
   select *,case when eligible and eligible_total>0 then
    (floor((quote->>'discount_total')::numeric*100*cumulative/eligible_total)-floor((quote->>'discount_total')::numeric*100*(cumulative-quantity*unit_price)/eligible_total))/100
     else 0 end as allocated_discount from running
 ) insert into public.order_items(order_id,variant_id,product_name,brand_name,sku,colour_name,size_name,quantity,unit_price,regular_unit_price,discount_total,line_total)
 select oid,id,name,brand,sku,colour,size,quantity,unit_price,regular_price,allocated_discount,quantity*unit_price-allocated_discount from allocated;
 if (select sum(line_total) from public.order_items where order_id=oid)<>(quote->>'subtotal')::numeric-(quote->>'discount_total')::numeric then raise exception 'SNAPSHOT_MISMATCH'; end if;
 if quote->>'promotion_id' is not null then insert into public.order_discounts(order_id,promotion_id,code,description,amount)
   select oid,id,code,name,(quote->>'discount_total')::numeric from public.promotions where id=(quote->>'promotion_id')::uuid; end if;
 update public.stock_reservations set order_id=oid where id=reservation;
 insert into public.payment_transactions(order_id,provider,idempotency_key,amount) values(oid,p_provider,p_checkout_key,(quote->>'grand_total')::numeric);
 if p_user_id is null then insert into private.order_access_tokens(order_id,token_hash,expires_at) values(oid,p_order_token_hash,now()+interval '180 days'); end if;
 insert into private.order_notifications(order_id,event_key) values(oid,'order_created') on conflict do nothing;
 return private.commerce_order_data(oid);
end $$;

create function private.commerce_close_unpaid(p_order_id uuid,p_status public.order_status,p_payment public.payment_status) returns void
language plpgsql security invoker set search_path='' as $$
declare r uuid; begin
 select id into r from public.stock_reservations where order_id=p_order_id;
 if r is not null and exists(select 1 from public.stock_reservations where id=r and status='active') then perform public.release_stock(r); end if;
 update public.orders set order_status=p_status,payment_status=p_payment where id=p_order_id;
 update public.payment_transactions set status='cancelled',initiation_lease_until=null where order_id=p_order_id and status='pending';
 update public.carts set status='abandoned' where id=(select cart_id from public.orders where id=p_order_id) and status='open';
end $$;

create function public.commerce_expire() returns integer language plpgsql security invoker set search_path='' as $$
declare row_order record; n integer:=0; begin
 for row_order in select o.id,o.cart_id from public.orders o where o.order_status='pending' and o.payment_status in ('unpaid','pending') and o.reservation_expires_at<=clock_timestamp()
   order by o.reservation_expires_at limit 50 loop
   perform 1 from public.carts where id=row_order.cart_id for update skip locked;
   if not found then continue; end if;
   perform 1 from public.orders where id=row_order.id and order_status='pending' and payment_status in ('unpaid','pending') and reservation_expires_at<=clock_timestamp() for update;
   if found then perform private.commerce_close_unpaid(row_order.id,'cancelled','failed');n:=n+1; end if;
 end loop;
 return n;
end $$;

create function public.commerce_cancel_order(p_order_id uuid,p_user_id uuid default null,p_token_hash text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.orders%rowtype; begin
 perform private.commerce_assert_order(p_order_id,p_user_id,p_token_hash);
 perform 1 from public.carts where id=(select cart_id from public.orders where id=p_order_id) for update;
 select * into o from public.orders where id=p_order_id for update;
 if o.order_status='cancelled' then return private.commerce_order_data(o.id); end if;
 if o.order_status<>'pending' or o.payment_status not in ('pending','unpaid','failed') then raise exception 'CANCELLATION_NOT_ALLOWED'; end if;
 perform private.commerce_close_unpaid(o.id,'cancelled','failed');return private.commerce_order_data(o.id);
end $$;

create function public.commerce_payment_attempt(p_order_id uuid,p_operation text,p_provider text,p_reference text default null,p_redirect_url text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.orders%rowtype; t public.payment_transactions%rowtype; begin
 perform 1 from public.carts where id=(select cart_id from public.orders where id=p_order_id) for update;
 select * into o from public.orders where id=p_order_id for update;
 select * into t from public.payment_transactions where order_id=o.id and provider=p_provider order by created_at desc limit 1 for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if o.order_status<>'pending' or o.payment_status<>'pending' or o.reservation_expires_at<=clock_timestamp() or t.status<>'pending' then raise exception 'PAYMENT_CLOSED'; end if;
 if p_operation='claim' then
   if t.provider_reference is not null then return to_jsonb(t)||jsonb_build_object('claimed',false); end if;
   if t.initiation_lease_until>clock_timestamp() then return jsonb_build_object('claimed',false,'initializing',true); end if;
   update public.payment_transactions set initiation_lease_until=clock_timestamp()+interval '60 seconds' where id=t.id;
   return jsonb_build_object('claimed',true,'id',t.id,'amount',t.amount::text,'currency',t.currency,'idempotency_key',t.idempotency_key);
 elsif p_operation='attach' then
   if length(p_reference) not between 1 and 200 or length(p_redirect_url)>2048 or p_redirect_url !~ '^https://' then raise exception 'INVALID_PAYMENT_REFERENCE'; end if;
   if t.provider_reference is not null and t.provider_reference<>p_reference then raise exception 'REFERENCE_CONFLICT'; end if;
   update public.payment_transactions set provider_reference=p_reference,redirect_url=p_redirect_url,initiation_lease_until=null where id=t.id;
 elsif p_operation='uncertain' then
   update public.payment_transactions set review_required=true where id=t.id;
 else raise exception 'INVALID_INPUT'; end if;
 return private.commerce_order_data(o.id);
end $$;

-- This is a trusted verification boundary, never a public/browser RPC. Only a
-- provider adapter that has verified the RAW request signature may call it.
create function public.commerce_payment_event(p_event jsonb,p_payload_sha256 text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.orders%rowtype; t public.payment_transactions%rowtype; evt public.payment_events%rowtype;
 v_provider text:=p_event->>'provider'; v_reference text:=p_event->>'providerReference'; v_event_id text:=p_event->>'eventId';
 oid uuid:=(p_event->>'orderId')::uuid; state text:=p_event->>'status'; amount numeric(12,2):=(p_event->>'amount')::numeric;
 rid uuid; refundable numeric(12,2); refund_value numeric(12,2); previous_refund public.refunds%rowtype;
begin
 if p_payload_sha256 !~ '^[a-f0-9]{64}$' or length(v_event_id) not between 1 and 200 or length(v_reference) not between 1 and 200
   or state not in ('succeeded','failed','refunded') or p_event->>'currency'<>'LKR' then raise exception 'INVALID_PAYMENT_EVENT'; end if;
 perform pg_advisory_xact_lock(hashtextextended('payment-event:'||v_provider||':'||v_event_id,0));
 perform 1 from public.carts where id=(select cart_id from public.orders where id=oid) for update;
 select * into o from public.orders where id=oid for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 select * into t from public.payment_transactions where order_id=oid and payment_transactions.provider=v_provider order by created_at desc limit 1 for update;
 if not found or amount is distinct from t.amount or amount<>o.grand_total or t.currency<>p_event->>'currency' then raise exception 'PAYMENT_MISMATCH'; end if;
 if t.provider_reference is not null and t.provider_reference<>v_reference then raise exception 'PAYMENT_MISMATCH'; end if;
 select * into evt from public.payment_events e where e.provider=v_provider and e.event_id=v_event_id;
 if found then
   if evt.payload_sha256<>p_payload_sha256 or evt.payment_transaction_id<>t.id then raise exception 'PAYMENT_REPLAY'; end if;
   return jsonb_build_object('duplicate',true,'order_id',oid);
 end if;
 insert into public.payment_events(provider,event_id,payment_transaction_id,payload_sha256) values(v_provider,v_event_id,t.id,p_payload_sha256) returning * into evt;
 if t.provider_reference is null then update public.payment_transactions set provider_reference=v_reference where id=t.id; end if;
 if state='succeeded' and t.status<>'succeeded' then
   select id into rid from public.stock_reservations where order_id=oid for update;
   if o.order_status='pending' and o.payment_status='pending' and exists(select 1 from public.stock_reservations where id=rid and status='active' and expires_at>clock_timestamp()) then
     -- Lock stock, then recheck time; late captured money is never allowed to
     -- oversell. It goes to explicit refund/reconciliation without a paid invoice.
     perform i.variant_id from public.inventory i join public.stock_reservation_items ri on ri.variant_id=i.variant_id where ri.reservation_id=rid order by i.variant_id for update of i;
   end if;
   if o.order_status='pending' and o.payment_status='pending' and exists(select 1 from public.stock_reservations where id=rid and status='active' and expires_at>clock_timestamp()) then
     perform public.consume_stock(rid,oid);
     update public.payment_transactions set review_required=false where id=t.id;
     update public.orders set payment_status='paid' where id=oid;
     insert into public.invoices(order_id,seller_snapshot,buyer_snapshot,subtotal,discount_total,delivery_fee,tax_total,grand_total)
       values(oid,o.seller_snapshot,jsonb_build_object('name',o.customer_name,'email',o.email,'phone',o.phone,'fulfilment_method',o.fulfilment_method,'address',o.shipping_address),o.subtotal,o.discount_total,o.delivery_fee,o.tax_total,o.grand_total)
       on conflict(order_id) do nothing;
   else
     if rid is not null and exists(select 1 from public.stock_reservations where id=rid and status='active') then perform public.release_stock(rid); end if;
     update public.orders set payment_status='refund_pending' where id=oid;
     update public.payment_transactions set review_required=true where id=t.id;
     update public.carts set status='abandoned' where id=o.cart_id and status='open';
   end if;
   update public.payment_transactions set status='succeeded',verified_at=clock_timestamp(),initiation_lease_until=null where id=t.id;
   insert into private.order_notifications(order_id,event_key) values(oid,'payment_received') on conflict do nothing;
 elsif state='failed' and t.status in ('pending','cancelled') and o.payment_status in ('pending','unpaid','failed') then
   perform private.commerce_close_unpaid(oid,'cancelled','failed');
   update public.payment_transactions set status='failed',verified_at=clock_timestamp(),initiation_lease_until=null where id=t.id;
   insert into private.order_notifications(order_id,event_key) values(oid,'payment_failed') on conflict do nothing;
 elsif state='refunded' then
   if t.status<>'succeeded' or t.verified_at is null or length(coalesce(p_event->>'refundReference','')) not between 1 and 200 then raise exception 'INVALID_REFUND'; end if;
   refund_value:=(p_event->>'refundAmount')::numeric;
   if refund_value is null or refund_value<=0 then raise exception 'INVALID_REFUND'; end if;
   select * into previous_refund from public.refunds where payment_transaction_id=t.id and provider_reference=p_event->>'refundReference';
   if found then
     if previous_refund.amount<>refund_value then raise exception 'PAYMENT_REPLAY'; end if;
   else
     select t.amount-coalesce(sum(r.amount),0) into refundable from public.refunds r where r.payment_transaction_id=t.id and r.status in ('pending','succeeded');
     if refund_value>refundable then raise exception 'REFUND_EXCEEDS_CAPTURE'; end if;
     insert into public.refunds(payment_transaction_id,provider_reference,idempotency_key,amount,reason,status)
       values(t.id,p_event->>'refundReference',gen_random_uuid(),refund_value,'Verified provider refund','succeeded');
   end if;
   update public.orders set payment_status=case when (select coalesce(sum(r.amount),0) from public.refunds r where r.payment_transaction_id=t.id and r.status='succeeded')=t.amount
     then 'refunded'::public.payment_status else 'partially_refunded'::public.payment_status end where id=oid;
   insert into private.order_notifications(order_id,event_key) values(oid,'refund:'||(p_event->>'refundReference')) on conflict do nothing;
 end if;
 update public.payment_events set processed_at=clock_timestamp() where id=evt.id;
 return jsonb_build_object('duplicate',false,'order_id',oid);
end $$;

create function public.commerce_invoice(p_order_id uuid,p_user_id uuid default null,p_token_hash text default null,p_admin_id uuid default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare data jsonb; begin
 if p_admin_id is not null then perform private.assert_catalogue_admin(p_admin_id); else perform private.commerce_assert_order(p_order_id,p_user_id,p_token_hash); end if;
 select jsonb_build_object('id',i.id,'invoice_number',i.invoice_number,'issued_at',i.issued_at,'seller',i.seller_snapshot,'buyer',i.buyer_snapshot,
   'subtotal',i.subtotal::text,'discount_total',i.discount_total::text,'delivery_fee',i.delivery_fee::text,'tax_total',i.tax_total::text,'grand_total',i.grand_total::text,
   'order',private.commerce_order_data(i.order_id)) into data from public.invoices i where i.order_id=p_order_id
   and exists(select 1 from public.payment_transactions t where t.order_id=i.order_id and t.status='succeeded' and t.verified_at is not null);
 if data is null then raise exception 'INVOICE_NOT_AVAILABLE'; end if;
 return data;
end $$;

create function public.admin_commerce_orders(p_actor_id uuid,p_order_id uuid default null,p_page integer default 1,p_search text default '') returns jsonb
language plpgsql stable security invoker set search_path='' as $$ begin
 perform private.assert_catalogue_admin(p_actor_id);
 if p_page not between 1 and 10000 or length(p_search)>100 then raise exception 'INVALID_INPUT'; end if;
 if p_order_id is not null then return private.commerce_order_data(p_order_id); end if;
 return jsonb_build_object('total',(select count(*) from public.orders where position(lower(p_search) in lower(order_number||' '||customer_name||' '||email))>0),
  'orders',coalesce((select jsonb_agg(x.data order by x.placed_at desc) from (select placed_at,private.commerce_order_data(id) as data from public.orders
    where position(lower(p_search) in lower(order_number||' '||customer_name||' '||email))>0 order by placed_at desc,id limit 24 offset (p_page-1)*24) x),'[]'::jsonb));
end $$;

create function public.admin_commerce_status(p_actor_id uuid,p_order_id uuid,p_status text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.orders%rowtype; allowed boolean:=false; begin
 perform private.assert_catalogue_admin(p_actor_id);
 perform 1 from public.carts where id=(select cart_id from public.orders where id=p_order_id) for update;
 select * into o from public.orders where id=p_order_id for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if o.order_status::text=p_status then return private.commerce_order_data(o.id); end if;
 if p_status in ('cancelled','rejected') and o.order_status in ('pending','confirmed','processing') then
   if o.payment_status in ('paid','partially_refunded','refund_pending') then
     update public.orders set order_status=p_status::public.order_status,payment_status='refund_pending' where id=o.id;
     update public.payment_transactions set review_required=true where order_id=o.id and status='succeeded';
     insert into private.order_notifications(order_id,event_key) values(o.id,'refund_review') on conflict do nothing;
   else perform private.commerce_close_unpaid(o.id,p_status::public.order_status,o.payment_status); end if;
   return private.commerce_order_data(o.id);
 end if;
 if o.payment_status<>'paid' then raise exception 'PAYMENT_NOT_VERIFIED'; end if;
 allowed:=(o.order_status='pending' and p_status='confirmed') or (o.order_status='confirmed' and p_status='processing')
   or (o.order_status='processing' and p_status='dispatched' and o.fulfilment_method='delivery')
   or (o.order_status in ('dispatched','shipped') and p_status='delivered')
   or (o.order_status='delivered' and p_status='completed')
   or (o.order_status='processing' and p_status='completed' and o.fulfilment_method='pickup');
 if not allowed then raise exception 'STATUS_TRANSITION_NOT_ALLOWED'; end if;
 update public.orders set order_status=p_status::public.order_status where id=o.id;
 return private.commerce_order_data(o.id);
end $$;

create function public.admin_commerce_settings(p_actor_id uuid,p_settings jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare item jsonb; zone_id uuid; begin
 perform private.assert_catalogue_admin(p_actor_id);
 if p_settings is not null then
   if (p_settings->>'reservation_seconds')::integer not between 60 and 1800 or length(p_settings->>'pickup_instructions')>2000
      or (p_settings->>'default_delivery_fee')::public.money_amount is null or jsonb_array_length(p_settings->'zones')>30 then raise exception 'INVALID_SETTINGS'; end if;
   update public.store_settings set default_delivery_fee=(p_settings->>'default_delivery_fee')::public.money_amount,
     pickup_instructions=p_settings->>'pickup_instructions',reservation_seconds=(p_settings->>'reservation_seconds')::integer where id;
   for item in select value from jsonb_array_elements(p_settings->'zones') loop
     zone_id:=coalesce(nullif(item->>'id','')::uuid,gen_random_uuid());
     if length(trim(item->>'name')) not between 1 and 100 or jsonb_array_length(item->'districts') not between 1 and 25 then raise exception 'INVALID_SETTINGS'; end if;
     insert into public.delivery_zones(id,name,districts,fee,free_over,is_active)
       values(zone_id,trim(item->>'name'),array(select trim(value) from jsonb_array_elements_text(item->'districts')),
         (item->>'fee')::public.money_amount,nullif(item->>'free_over','')::public.money_amount,(item->>'is_active')::boolean)
       on conflict(id) do update set name=excluded.name,districts=excluded.districts,fee=excluded.fee,free_over=excluded.free_over,is_active=excluded.is_active;
   end loop;
 end if;
 return public.commerce_configuration()||jsonb_build_object('zones',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'districts',districts,
   'fee',fee::text,'free_over',free_over::text,'is_active',is_active) order by name) from public.delivery_zones),'[]'::jsonb));
end $$;

create function public.admin_commerce_notifications(p_actor_id uuid,p_ack_id uuid default null) returns jsonb
language plpgsql security invoker set search_path='' as $$ begin
 perform private.assert_catalogue_admin(p_actor_id);
 if p_ack_id is not null then update private.order_notifications set acknowledged_at=coalesce(acknowledged_at,clock_timestamp()) where id=p_ack_id; end if;
 return jsonb_build_object('unread',(select count(*) from private.order_notifications where acknowledged_at is null),
  'notifications',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select n.id,n.order_id,o.order_number,n.event_key,n.created_at,n.acknowledged_at
    from private.order_notifications n join public.orders o on o.id=n.order_id where n.acknowledged_at is null order by n.created_at desc limit 20) x),'[]'::jsonb));
end $$;

-- Reset default PUBLIC EXECUTE for every new narrow service boundary.
do $$ declare f record; begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where (n.nspname='public' and (p.proname like 'commerce\_%' escape '\' or p.proname like 'admin_commerce\_%' escape '\'))
     or (n.nspname='private' and p.proname like 'commerce\_%' escape '\') loop
   execute format('revoke all on function %s from public,anon,authenticated',f.signature);
   execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
commit;
