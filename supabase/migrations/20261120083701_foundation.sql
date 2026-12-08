begin;

create schema private;
revoke all on schema private from public;

-- Decimal money throughout; rejecting NaN as well as negative/infinite amounts.
create domain public.money_amount as numeric(12,2)
  check (value >= 0 and value < 10000000000);
create type public.order_status as enum ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled');
create type public.payment_status as enum ('unpaid', 'pending', 'paid', 'failed', 'partially_refunded', 'refunded');
create type public.transaction_status as enum ('pending', 'succeeded', 'failed', 'cancelled');
create type public.reservation_status as enum ('active', 'released', 'consumed');

create table private.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.admin_users enable row level security;

create table public.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (char_length(full_name) <= 200),
  phone text check (char_length(phone) <= 32),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recipient text not null check (char_length(recipient) between 1 and 200),
  phone text not null check (char_length(phone) between 1 and 32),
  line1 text not null check (char_length(line1) between 1 and 300),
  line2 text check (char_length(line2) <= 300),
  city text not null check (char_length(city) between 1 and 100),
  district text not null check (char_length(district) between 1 and 100),
  postal_code text check (char_length(postal_code) <= 20),
  country_code text not null default 'LK' check (country_code = 'LK'),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index addresses_user_idx on public.customer_addresses(user_id);
create unique index addresses_one_default_idx on public.customer_addresses(user_id) where is_default;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete restrict,
  name text not null check (length(name) between 1 and 150),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create index categories_parent_idx on public.categories(parent_id);
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 150),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid references public.brands(id) on delete restrict,
  name text not null check (length(name) between 1 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '',
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  base_price public.money_amount not null,
  currency text not null default 'LKR' check (currency = 'LKR'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index products_brand_idx on public.products(brand_id);
create index products_active_idx on public.products(created_at desc) where status = 'active';
create table public.product_categories (
  product_id uuid not null references public.products(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  primary key (product_id, category_id)
);
create index product_categories_category_idx on public.product_categories(category_id);
create table public.product_colours (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  hex_code text check (hex_code ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order integer not null default 0,
  unique (product_id, name), unique (product_id, id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.sizes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 50),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  colour_id uuid not null,
  size_id uuid not null references public.sizes(id) on delete restrict,
  sku text not null unique check (length(sku) between 1 and 100),
  price_override public.money_amount,
  is_active boolean not null default false,
  foreign key (product_id, colour_id) references public.product_colours(product_id, id) on delete restrict,
  unique (product_id, colour_id, size_id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index variants_colour_idx on public.product_variants(colour_id);
create index variants_size_idx on public.product_variants(size_id);
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  colour_id uuid,
  storage_path text not null unique check (length(storage_path) > 0 and storage_path !~ '(^/|\.\.)'),
  alt_text text not null check (length(alt_text) between 1 and 300),
  sort_order integer not null default 0,
  foreign key (product_id, colour_id) references public.product_colours(product_id, id) on delete restrict,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index images_product_colour_idx on public.product_images(product_id, colour_id, sort_order);
create index images_colour_idx on public.product_images(colour_id);
create table public.inventory (
  variant_id uuid primary key references public.product_variants(id) on delete restrict,
  stock_on_hand integer not null default 0 check (stock_on_hand >= 0),
  updated_at timestamptz not null default now()
);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  guest_token_hash text unique check (guest_token_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'open' check (status in ('open', 'converted', 'abandoned')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((user_id is not null) <> (guest_token_hash is not null))
);
create index carts_user_idx on public.carts(user_id);
create unique index carts_one_open_per_user_idx on public.carts(user_id) where status = 'open' and user_id is not null;
create table public.cart_items (
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity integer not null check (quantity between 1 and 100),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (cart_id, variant_id)
);
create index cart_items_variant_idx on public.cart_items(variant_id);

create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  districts text[] not null check (cardinality(districts) > 0),
  fee public.money_amount not null,
  free_over public.money_amount,
  is_active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{1,40}$'),
  name text not null,
  kind text not null check (kind in ('fixed', 'percentage')),
  fixed_amount public.money_amount,
  percentage numeric(5,2) check (percentage > 0 and percentage <= 100),
  minimum_subtotal public.money_amount not null default 0,
  maximum_discount public.money_amount,
  max_redemptions integer check (max_redemptions > 0),
  starts_at timestamptz not null, ends_at timestamptz not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((kind = 'fixed' and fixed_amount is not null and percentage is null) or
         (kind = 'percentage' and percentage is not null and fixed_amount is null))
);
create table public.promotion_products (
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  primary key (promotion_id, product_id)
);
create index promotion_products_product_idx on public.promotion_products(product_id);

create sequence private.order_number_seq;
create sequence private.invoice_number_seq;
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('LO-' || lpad(nextval('private.order_number_seq')::text, 12, '0')),
  checkout_key uuid not null unique,
  user_id uuid references auth.users(id) on delete set null,
  cart_id uuid unique references public.carts(id) on delete restrict,
  email text not null check (length(email) between 3 and 254),
  customer_name text not null,
  phone text not null,
  shipping_address jsonb not null check (jsonb_typeof(shipping_address) = 'object' and shipping_address <> '{}'::jsonb),
  billing_address jsonb check (jsonb_typeof(billing_address) = 'object'),
  delivery_zone_id uuid references public.delivery_zones(id) on delete restrict,
  delivery_zone_name text not null,
  currency text not null default 'LKR' check (currency = 'LKR'),
  subtotal public.money_amount not null,
  discount_total public.money_amount not null default 0,
  delivery_fee public.money_amount not null,
  tax_total public.money_amount not null default 0,
  grand_total public.money_amount not null,
  order_status public.order_status not null default 'pending',
  payment_status public.payment_status not null default 'unpaid',
  placed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_total <= subtotal),
  check (grand_total = subtotal - discount_total + delivery_fee + tax_total)
);
create index orders_user_idx on public.orders(user_id, placed_at desc);
create index orders_delivery_zone_idx on public.orders(delivery_zone_id);
create index orders_status_idx on public.orders(order_status, placed_at desc);
-- High-entropy guest tracking credentials are hashed and never exposed by REST.
-- Order numbers are references, never authentication secrets.
create table private.order_access_tokens (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
create index access_tokens_order_idx on private.order_access_tokens(order_id);
alter table private.order_access_tokens enable row level security;
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  product_name text not null, sku text not null, colour_name text not null, size_name text not null,
  quantity integer not null check (quantity between 1 and 100),
  unit_price public.money_amount not null,
  discount_total public.money_amount not null default 0,
  line_total public.money_amount not null,
  created_at timestamptz not null default now(),
  unique (order_id, variant_id),
  check (discount_total <= quantity * unit_price),
  check (line_total = quantity * unit_price - discount_total)
);
create index order_items_variant_idx on public.order_items(variant_id);
create table public.order_discounts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  promotion_id uuid references public.promotions(id) on delete restrict,
  code text not null, description text not null,
  amount public.money_amount not null,
  created_at timestamptz not null default now(),
  unique(order_id, code)
);
create index discounts_promotion_idx on public.order_discounts(promotion_id);
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  invoice_number text not null unique default ('LI-' || lpad(nextval('private.invoice_number_seq')::text, 12, '0')),
  seller_snapshot jsonb not null check (jsonb_typeof(seller_snapshot) = 'object' and seller_snapshot <> '{}'::jsonb),
  buyer_snapshot jsonb not null check (jsonb_typeof(buyer_snapshot) = 'object' and buyer_snapshot <> '{}'::jsonb),
  currency text not null default 'LKR' check (currency = 'LKR'),
  subtotal public.money_amount not null,
  discount_total public.money_amount not null default 0,
  delivery_fee public.money_amount not null,
  tax_total public.money_amount not null default 0,
  grand_total public.money_amount not null,
  issued_at timestamptz not null default now(),
  check (discount_total <= subtotal),
  check (grand_total = subtotal - discount_total + delivery_fee + tax_total)
);
create table public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null check (length(provider) between 1 and 100),
  provider_reference text,
  idempotency_key uuid not null unique,
  amount public.money_amount not null check (amount > 0),
  currency text not null default 'LKR' check (currency = 'LKR'),
  status public.transaction_status not null default 'pending',
  verified_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (provider, provider_reference), unique (id, order_id),
  check (status <> 'succeeded' or verified_at is not null)
);
create index payment_transactions_order_idx on public.payment_transactions(order_id);
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_transaction_id uuid not null references public.payment_transactions(id) on delete restrict,
  provider_reference text,
  idempotency_key uuid not null unique,
  amount public.money_amount not null check (amount > 0),
  reason text not null,
  status public.transaction_status not null default 'pending',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (payment_transaction_id, provider_reference)
);
create index refunds_payment_idx on public.refunds(payment_transaction_id);
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null, event_id text not null,
  payment_transaction_id uuid references public.payment_transactions(id) on delete restrict,
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  received_at timestamptz not null default now(), processed_at timestamptz,
  unique (provider, event_id)
);
create index payment_events_transaction_idx on public.payment_events(payment_transaction_id);
create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  from_status public.order_status, to_status public.order_status not null,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index order_history_order_idx on public.order_status_history(order_id, created_at);
create index order_history_actor_idx on public.order_status_history(actor_id);

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete restrict,
  order_id uuid unique references public.orders(id) on delete restrict,
  idempotency_key uuid not null unique,
  status public.reservation_status not null default 'active',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (expires_at > created_at),
  check (status <> 'consumed' or order_id is not null)
);
create index reservations_cart_idx on public.stock_reservations(cart_id);
create index reservations_active_expiry_idx on public.stock_reservations(expires_at) where status = 'active';
create table public.stock_reservation_items (
  reservation_id uuid not null references public.stock_reservations(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity integer not null check (quantity between 1 and 100),
  primary key (reservation_id, variant_id)
);
create index reservation_items_variant_idx on public.stock_reservation_items(variant_id);

create table public.homepage_sections (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title text not null,
  kind text not null check (kind in ('text', 'category', 'product_collection')),
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  sort_order integer not null default 0,
  is_active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null, alt_text text not null,
  storage_path text not null,
  link_path text check (link_path ~ '^/[^/\\]' and link_path !~ '[[:cntrl:]]'),
  starts_at timestamptz, ends_at timestamptz,
  sort_order integer not null default 0,
  is_active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create table public.store_settings (
  id boolean primary key default true check (id),
  business_name text not null,
  address text not null, phone text not null,
  email text,
  currency text not null default 'LKR' check (currency = 'LKR'),
  language text not null default 'en' check (language = 'en'),
  timezone text not null default 'Asia/Colombo',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
-- Only verified business information from the brief, not invented operational data.
insert into public.store_settings (business_name, address, phone)
values ('LOHAS Factory Outlet', '19/B/1 Ranmuthugala Rd, Kadawatha 11850, Sri Lanka', '070 158 1227');

create function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
do $$ declare t record; begin
  for t in select table_name from information_schema.columns where table_schema = 'public' and column_name = 'updated_at'
  loop execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t.table_name); end loop;
end $$;

create function private.reject_snapshot_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Historical snapshots are immutable' using errcode = '23514'; end;
$$;
create trigger immutable_order_items before update or delete on public.order_items for each row execute function private.reject_snapshot_change();
create trigger immutable_order_discounts before update or delete on public.order_discounts for each row execute function private.reject_snapshot_change();
create trigger immutable_invoices before update or delete on public.invoices for each row execute function private.reject_snapshot_change();
create trigger immutable_order_history before delete on public.order_status_history for each row execute function private.reject_snapshot_change();

create function private.protect_history() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.actor_id is distinct from old.actor_id and new.actor_id is not null)
     or (to_jsonb(new) - 'actor_id') is distinct from (to_jsonb(old) - 'actor_id') then
    raise exception 'Order history is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger protect_order_history before update on public.order_status_history for each row execute function private.protect_history();

create function private.protect_order_snapshot() returns trigger language plpgsql set search_path = '' as $$
begin
  -- Auth deletion may clear user_id; ownership can never be assigned to another customer.
  if (new.user_id is distinct from old.user_id and new.user_id is not null)
     or (to_jsonb(new) - array['user_id','order_status','payment_status','updated_at'])
        is distinct from (to_jsonb(old) - array['user_id','order_status','payment_status','updated_at']) then
    raise exception 'Order snapshot is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger protect_order_snapshot before update on public.orders for each row execute function private.protect_order_snapshot();
create trigger prevent_order_delete before delete on public.orders for each row execute function private.reject_snapshot_change();

create function private.record_order_status() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history(order_id, to_status, actor_id) values (new.id, new.order_status, auth.uid());
  elsif old.order_status is distinct from new.order_status then
    insert into public.order_status_history(order_id, from_status, to_status, actor_id) values (new.id, old.order_status, new.order_status, auth.uid());
  end if;
  return new;
end;
$$;
create trigger record_order_status after insert or update on public.orders for each row execute function private.record_order_status();

commit;
