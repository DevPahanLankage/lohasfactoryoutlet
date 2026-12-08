# Commerce operations

Phase 2C provides persistent bags, authoritative checkout quotes, atomic stock
holds/orders/payment attempts, verified-event processing and paid snapshot PDFs.
**Purchasing remains disabled until a real payment adapter is implemented and
verified.** `PAYMENT_PROVIDER` alone cannot enable checkout. No deployment was
performed. See [the dated validation report](phase-2c-report.md).

## Customer flow

Select an available colour/size, add it to the bag, and edit quantity, remove or
replace a variant at `/cart`. Prices and availability come from the database.
Changed prices require explicit acceptance. Invalid/unpublished items cannot be
purchased. The header counts units; reads never create bags. Guest bags persist
for 30 days using HttpOnly, SameSite=Lax cookies (Secure with HTTPS `APP_URL`).

Guests can review checkout without registration. Sign-in/confirmation merges the
guest bag into the account bag. Duplicate quantities are capped at 100 with a
notice; stock is revalidated. Abandoned bags can be restored with new guest
credentials. Completed orders do not resurrect a previously purchased bag.

Checkout requires name, phone and email. Pickup at LOHAS Factory Outlet, Kadawatha
is free; delivery requires street address, city and district. Review recalculates
subtotal, promotion, delivery and total. Customers explicitly accept the quote.
The fingerprint acknowledges totals; checkout repeats validation under locks.
Form details remain after recoverable errors.

With an adapter, initiation leads through the private order page to the provider's
allowed HTTPS hosted-payment origin. Returning only redirects; it never proves
payment. Guests retain the private order UUID and access code shown on the order
page and recover access at `/orders/access`. Codes never go in query strings.
Sequential order numbers are not credentials. Account orders require the verified
owner; email matching never attaches a guest order to an account, and a guest
capability cannot open an account order after logout.

## Settings and administrator orders

`/admin/settings` configures default delivery (initial LKR 400.00), pickup
instructions, reservation duration (60–1800 seconds, initial 900), district zones,
rates and optional free-delivery thresholds. Enter money with two decimal places.
District matching is case insensitive. Overlapping zones select fewest districts,
then UUID order; configure non-overlapping lists for clarity. Free-delivery
thresholds use the products subtotal before coupon discount. Deactivate zones to
retain references. Existing order fees, seller details and deadlines are immutable.

`/admin/orders` provides search, pagination, customer/fulfilment snapshots, payment
references, reservation outcomes and invoices. Paid orders progress pending →
confirmed → processing, then dispatched → delivered → completed for delivery, or
processing → completed for pickup. Legacy `shipped` remains recognized. Unpaid
orders cannot be fulfilled. Eligible paid cancellation/rejection flags refund
pending/manual review; it **does not issue an external refund or automatically
restock sold inventory**. Reconcile the provider and use guarded inventory
adjustments only when justified.

Order-created/payment alerts commit independently of a dashboard. Overview/orders
polls every 15 seconds. Acknowledgement is idempotent; read failures retry and
failed acknowledgement remains retryable. Sound requires a browser gesture. There
is no external email/SMS notification delivery.

## Transactions, expiry and invoices

Existing `reserve_stock`, `consume_stock` and `release_stock` remain the primitives.
Checkout locks cart, product/inventory/variant rows in UUID order, configuration
and promotion, then atomically saves order/items/discount snapshots, one hold and
one pending payment attempt. `checkout_key` returns the same owned order on retry.
PostgreSQL numeric money and decimal strings preserve cents during allocations.

Availability subtracts only active, unexpired holds. Expiry frees availability
without a browser or scheduler. App reads also close/release up to 50 expired
pending orders per cleanup call. Without traffic, persisted status may remain
active until cleanup; expired holds still do not block selling. The UI distinguishes
logical expiry from stored active/released/consumed states.

Provider initiation happens after commit using the stored idempotency key and a
60-second lease. Timeouts record uncertainty/review, never fabricated failure or
success. An adapter verifies raw webhook signatures and required server queries.
SQL separately matches provider/reference/order/exact amount/LKR and deduplicates
event IDs/body hashes. Timely capture consumes stock and creates one invoice. Late
capture after expiry/cancellation enters refund review without stock consumption
or a paid invoice. Verified refund events serialize cumulative totals and deduplicate
references; they do not request external refunds or restock.

Authorized, private/no-store PDF downloads use immutable snapshots and BigInt
reconciliation. A paid invoice requires a verified successful transaction. PDFs
are generated on demand, not exposed through public Storage. Local Noto Latin,
Sinhala and Tamil fonts are embedded/subset under `public/fonts/OFL.txt` (SIL OFL).
Long content paginates; exact snapshot JSON is attached. Other scripts/glyphs are
not comprehensively supported. No legal/VAT details were invented.

## Before release

Follow [the provider checklist](payments.md). The business must select a card
gateway and supply official merchant/API details and sandbox credentials. KOKO
remains an adapter boundary. There is no COD, bank-transfer checkout, proof upload
or fake gateway. Bank-transfer questions remain WhatsApp enquiries.

Set canonical `APP_URL` to the real HTTPS origin. Configure exact Supabase Site
URL/allowed callback URLs, confirmation/SMTP and the intended password policy.
Registration UI requires 12 characters; test real email/PKCE and deployed HTTPS
cookies. Admin membership follows the existing explicit-identity manual procedure;
no administrator was created. Confirm legal invoice details and operational owners
for refunds/reconciliation. Configure pickup instructions and actual delivery zones.

Rate limits use private database rows and fail closed. Vercel automatically uses
its trusted forwarding boundary. Elsewhere, set `TRUST_PROXY_HEADERS=true` only
behind a trusted proxy that overwrites incoming forwarded headers. Otherwise a
conservative shared public bucket applies. Keep secrets server-only.

## Verification commands

```powershell
npm run check
npm run test:browser
npm run db:types:remote -- jaeyyqkkddzunxxtxwkb
npm run supabase:verify-schema -- jaeyyqkkddzunxxtxwkb
npm run commerce:validate -- jaeyyqkkddzunxxtxwkb
npm run test:concurrency -- jaeyyqkkddzunxxtxwkb
npm run env:audit -- --build
npm audit --audit-level=low
```

The reference must match local environment/CLI linkage. PGlite runs actual app
migrations with minimal Supabase platform doubles. Browser tests use local isolated
HTTP fixtures. Test adapters never enter the production registry. The cloud
commerce validator executes actual application-schema assertions and rolls back.
Sequence allocations can leave normal gaps. Its trusted payment events test SQL,
not a real payment/signature.

Concurrency validation creates four unique, initially absent, unexposed schemas,
installs namespace-transformed migration copies, and exposes one temporary
service-only RPC for independent PostgREST backend connections. A read-only
observer confirms an actual inventory lock wait. Cleanup removes only generated
schemas/wrapper and verifies absence. No business table or real Auth user is
touched. Explicit CLI database access and the existing server secret are needed.
Do not terminate cleanup or automatically run cloud mutation tests in CI. After a
crash, inspect only that run's printed prefix and verify ownership before cleanup.

For production HTTP checks, build first and run:

```powershell
npm start -- --hostname 127.0.0.1 --port 3100
# In another terminal:
npm run commerce:validate -- jaeyyqkkddzunxxtxwkb http://127.0.0.1:3100
npm run storefront:validate -- jaeyyqkkddzunxxtxwkb http://127.0.0.1:3100
npm run supabase:validate -- jaeyyqkkddzunxxtxwkb http://127.0.0.1:3100
```

The last command creates/removes temporary customer Auth users and Storage probes
to exercise live sessions; it creates no administrator. Its old concurrency
summary concerns its own sequential/numbering checks. `test:concurrency` supplies
the separate final-unit and multi-variant race evidence. Cloud mutation checks
are explicit, excluded from `npm run check`.
