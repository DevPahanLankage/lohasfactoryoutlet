# Database schema and transactional design

There are 29 application tables in `public`, five tables in `private`, and references
to Supabase-owned `auth.users`, `storage.buckets` and `storage.objects`. All application
tables have RLS enabled. All migrations run in transactions and are applied
in filename order. `public` is the only application schema exposed in local config.

## Tables and relationships

Phase 2D adds promotion/banner descriptions and nine optional business/public-content
fields, four service-only management RPCs and wall-clock edit stamps. No tables,
financial calculations or RLS policies are duplicated. Browser roles can read
eligible banner metadata but cannot select its private object path. The manifest
now compares column privileges as well as table grants. See
[store management](store-management.md) and the [Phase 2D report](phase-2d-report.md).

Phase 2C adds private `commerce_rate_limits` and `order_notifications`, cart revision
and observed prices, fulfilment/seller/brand snapshots, configurable delivery/hold
duration and payment initiation/review metadata. Existing snapshot triggers protect
all new order/item columns automatically. Sixteen service-only public commerce RPCs
reuse the original reservation functions; no browser grants or RLS are weakened.
See [commerce operations](commerce.md) for the implemented checkout protocol,
payment/refund transitions, exact-money rules and independent stock-race tests.
The later protocol discussion records the original design; the operations runbook
and [Phase 2C report](phase-2c-report.md) describe the current implemented behavior.

Phase 2B adds three read-only, service-only storefront projections and a partial
published-price index. It adds no tables or RLS policies. See
[public catalogue/media authorization](storefront.md#private-media-and-caching).

| Table | Relationships / purpose |
| --- | --- |
| `private.admin_users` | Auth user PK/FK; only trusted SQL can add/revoke administrator membership. |
| `customer_profiles` | Auth user PK/FK; optional profile, never stores authorization roles. |
| `customer_addresses` | Many per auth user; at most one default by partial unique index; LK only initially. |
| `categories` | Optional self-referencing parent; unique slug. Self-parent blocked; deeper cycle validation belongs to the category service. |
| `brands` | Unique slug, active flag. |
| `products` | Optional brand, unique slug, draft/active/archived status, base LKR price. |
| `product_categories` | Product/category many-to-many join. |
| `product_colours` | Product-local colour names, optional hex, ordering. Composite `(product_id,id)` key. |
| `sizes` | Shared named size vocabulary and ordering. |
| `product_variants` | Product + product-local colour + size unique; unique SKU and optional price override. |
| `product_images` | Product plus optional product-local colour; Storage object path, alt text and ordering. Null colour is the general gallery. |
| `inventory` | One row per variant, nonnegative stock on hand. Updates cannot undercut live holds; only never-referenced zero-stock rows can be deleted. |
| `carts` | Exactly one auth owner or hashed guest secret; expiry and open/converted/abandoned status. One open cart per registered user. |
| `cart_items` | Cart/variant unique pair, bounded positive quantity and observed-price acknowledgement; authoritative prices are always resolved from the catalogue. |
| `delivery_zones` | District coverage, exact fee and optional free-delivery threshold; active flag. No invented zones/fees seeded. |
| `promotions` | Unique code, fixed/percentage exclusive alternatives, validity window, minimum/cap and optional redemption limit. |
| `promotion_products` | Optional product scope. Empty set is reserved to mean store-wide; implement this explicitly in the checkout service. |
| `orders` | Optional user/cart, unique checkout idempotency key and sequence-based order number; address/contact, currency, price and delivery snapshots. |
| `private.order_access_tokens` | Order FK, unique SHA-256 credential hash, expiry and revocation; scoped guest order/invoice access. |
| `order_items` | Order/variant unique; immutable product name, SKU, colour, size, quantity and price/discount/line-total snapshots. |
| `order_discounts` | Immutable applied code, description and exact amount; optional original promotion FK. |
| `invoices` | One per order, unique sequence number, immutable seller/buyer JSON and fixed-precision total snapshots; authorized paid PDF rendering is implemented. |
| `payment_transactions` | Many attempts per order, provider/reference unique, unique idempotency key, amount/currency/status and verification time. |
| `refunds` | Many per payment; amount, reason, provider reference, idempotency and separate transaction status. |
| `payment_events` | Unique `(provider,event_id)` for replay protection; body hash, optional transaction link and processing time. No raw card/customer webhook payloads. |
| `order_status_history` | Append-only order transitions, optional Auth actor; initial/changed states are written automatically by a trigger. |
| `stock_reservations` | Cart, unique attempt key, optional unique order, expiry, active/released/consumed status. |
| `stock_reservation_items` | Reservation/variant quantities; independent snapshot of the cart being held. |
| `homepage_sections` | Typed section kind, validated object content and display order. |
| `banners` | Private asset path, alt text, local link, schedule and display order. |
| `store_settings` | Singleton verified business contact information, LKR/en/Asia/Colombo. No secrets or private configuration. |
| `private.storage_cleanup_jobs` | Durable unused-image/upload-intent outbox with eligibility time; server-only, RLS enabled. |

Phase 2A adds featured/sale/revision product fields, positive price constraints,
main-image selection and a configurable low-stock threshold to the original
tables. Its service-only admin RPCs provide atomic graph saves and safe deletion,
stock conflict detection, hierarchy edits and durable image cleanup. See
[administrator operations](admin-catalogue.md) for the exact rules and limits.

```mermaid
erDiagram
  AUTH_USERS ||--o| CUSTOMER_PROFILES : has
  AUTH_USERS ||--o{ CUSTOMER_ADDRESSES : saves
  AUTH_USERS ||--o{ ORDERS : owns
  AUTH_USERS ||--o| ADMIN_USERS : grants
  BRANDS ||--o{ PRODUCTS : groups
  PRODUCTS ||--o{ PRODUCT_COLOURS : offers
  PRODUCTS ||--o{ PRODUCT_CATEGORIES : categorizes
  CATEGORIES ||--o{ PRODUCT_CATEGORIES : contains
  PRODUCT_COLOURS ||--o{ PRODUCT_VARIANTS : combines
  SIZES ||--o{ PRODUCT_VARIANTS : sizes
  PRODUCT_VARIANTS ||--|| INVENTORY : stocks
  PRODUCTS ||--o{ PRODUCT_IMAGES : illustrates
  CARTS ||--o{ CART_ITEMS : contains
  PRODUCT_VARIANTS ||--o{ CART_ITEMS : selects
  CARTS ||--o{ STOCK_RESERVATIONS : holds
  STOCK_RESERVATIONS ||--o{ STOCK_RESERVATION_ITEMS : snapshots
  ORDERS ||--o{ ORDER_ITEMS : snapshots
  ORDERS ||--o| INVOICES : invoices
  ORDERS ||--o{ PAYMENT_TRANSACTIONS : attempts
  PAYMENT_TRANSACTIONS ||--o{ REFUNDS : refunds
  PAYMENT_TRANSACTIONS ||--o{ PAYMENT_EVENTS : verifies
  ORDERS ||--o{ ORDER_STATUS_HISTORY : records
  ORDERS ||--o{ ORDER_ACCESS_TOKENS : authorizes
  DELIVERY_ZONES ||--o{ ORDERS : quotes
  PROMOTIONS ||--o{ ORDER_DISCOUNTS : applies
  ORDERS ||--o{ ORDER_DISCOUNTS : preserves
```

## Integrity and history

- Money uses `money_amount`, a `numeric(12,2)` domain rejecting negative, NaN and
  out-of-range values; percentages use `numeric(5,2)`. No floating-point columns.
- Order totals must equal subtotal minus discount plus delivery plus tax. Item
  totals must equal quantity times unit price minus discount. Discounts cannot
  exceed the relevant subtotal.
- Unique order/invoice numbers use independent PostgreSQL sequences, not `max()+1`
  or timestamps. Number gaps are normal. Numbers are references, not secrets.
- Order-item, order-discount and invoice updates/deletes fail via triggers.
  Order commercial/contact snapshots cannot change; order/payment state may change.
  Auth deletion can clear customer/actor FKs without altering the historical sale.
- Historical variant, promotion and delivery-zone references use RESTRICT. Archive
  catalogue data instead of deleting referenced records. Saved addresses can be
  deleted without changing order addresses. Profile/address/carts cascade on Auth
  deletion, but a cart referenced by an order can block deletion; use a deliberate
  anonymization/retention workflow rather than blindly deleting Auth users.
- PK/unique indexes and additional FK/owner/status/expiry indexes cover the expected
  joins. All mutable records have update triggers; immutable records have creation
  or issue times only. No customer profiles are silently created by an Auth trigger.

## Reservation RPCs implemented now

Only `service_role` can execute `reserve_stock`, `release_stock`, `consume_stock`.
They run as SECURITY INVOKER with an empty search path. No web endpoint calls them.
The trusted caller must first verify the cart's registered owner or guest secret.

`reserve_stock(cart_id, idempotency_key, ttl_seconds = 900)` serializes duplicate
attempts with a transaction advisory lock, locks the cart, locks its items and then
inventory rows in UUID order, checks published/active variants, and subtracts all
unexpired active holds from stock. It reserves all items atomically or none, returns
the same live hold for retries, and rejects another live hold for the same cart.
TTL is constrained to 60–1800 seconds; the default is an engineering starting point,
not an approved store policy. Availability is derived from reservation rows, with
no separate reserved counter or cleanup dependency.

`release_stock(reservation_id)` locks cart then reservation and releases the hold.
Repeating a release is harmless; consumed holds cannot be released.

`consume_stock(reservation_id, order_id)` locks cart, reservation, order, then
inventory in UUID order. It requires an unexpired active hold, matching order cart
and exact order-item quantities. It checks expiry again after inventory lock waits,
marks the hold consumed, decrements stock and converts the cart in one transaction.
Repeating the same consume does not decrement stock again. A late payment after
expiry needs an explicit recovery/refund workflow; never consume an expired hold.

## Required checkout transaction in Phase 2

The reservation primitives are **not a full checkout**. Implement one narrow SQL
RPC, called only by a validated and authorized server service, to atomically:

1. Lock the cart before every cart-item edit or checkout operation. Freeze cart
   editing during a live reservation; do not update child rows first.
2. Re-read product/variant prices, resolve delivery-zone precedence, calculate
   discounts/tax in SQL decimals, and serialize promotion redemption checks by
   locking promotion rows. Never accept customer totals as authoritative.
3. Validate required shipping/contact fields and immutable JSON snapshot shapes.
   Invoice decimal totals must match the order snapshot.
4. Reserve stock and create the order, all order items, discounts and initial
   payment attempt in the same database transaction; use a unique checkout key.
5. Check aggregate item/discount totals against order totals and enforce permitted
   order/payment transitions. These cross-row rules are not implemented yet.
6. Commit, then call the provider with the payment idempotency key. Do not hold
   database locks while waiting on external HTTP. Retry/reconcile safely.
7. Verify the provider event and consume the hold atomically with successful payment
   state, or release it on cancellation/failure. Do not mark paid before commit.

Refund cumulative limits, transition rules, exact payment/order amount matching,
per-customer promotion limits, category cycle validation, delivery overlap rules,
invoice tax legality and snapshot JSON business validation are future service/RPC
requirements. Restrictive grants ensure customers cannot bypass them today.
Multi-connection race/deadlock tests against actual PostgreSQL are still required;
the embedded engine verifies sequential behaviour and SQL permissions only.
