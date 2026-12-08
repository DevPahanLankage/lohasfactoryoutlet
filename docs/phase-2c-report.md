# Phase 2C completion and validation report

Validated 1 December 2026 (Asia/Colombo) against Supabase
`jaeyyqkkddzunxxtxwkb` and a local production Next.js server.

**Result:** the cart, transactional checkout/order, reservation, verified-payment
boundary and invoice foundation is implemented and tested. It is ready for the
selected provider's integration. **Real purchasing is deliberately disabled:** no
card provider has been selected/registered, no KOKO API integration is available,
and no real payment was attempted. This is not a live-payment launch. No deployment
or administrator provisioning was performed.

## 1. Existing infrastructure reused

Reused all existing Supabase factories/environment conventions, request-bound Auth,
proxy refresh, live admin membership checks, storefront/editorial styling, private
media delivery, catalogue/variant/inventory projections, existing cart/order/payment
tables, exact-money helpers, immutable snapshot triggers, order/invoice sequences,
and `reserve_stock`/`release_stock`/`consume_stock`. Extended the payment contracts
instead of installing a fictional provider SDK. The Orders and Settings placeholders
now use actual guarded commerce services. No working client factory was replaced.

No usable notification sound/acknowledgement implementation was found during the
initial inspection, so a small persistent alert queue with opt-in sound was added.

## 2. Database changes and migration application

Preflight confirmed the original seven migrations matched remote history, no
commerce RPC/column conflicts, zero orders/carts and no validation namespaces.
Reviewed dry runs applied only these additive migrations, with no reset, seed,
business-data deletion or unrelated-object replacement:

| Migration | Change |
| --- | --- |
| `20261130045250_commerce_statuses.sql` | Add rejected/dispatched/completed and refund_pending enum values; retain legacy shipped. |
| `20261130045252_commerce_foundation.sql` | Cart/config/snapshot/payment metadata, two private tables, sixteen guarded service-only commerce RPCs and indexes. |
| `20261201053710_commerce_function_volatility.sql` | Correct reader volatility labels identified by remote SQL lint; no behavior/grant changes. |

The enum addition commits separately before its new values are used. Existing
migration files were not rewritten after application. All ten migration history
entries align. Official Supabase remote types were regenerated and verified against
the migration-derived model (29 public tables, 33 public application RPCs).

Exact remote/local manifest comparison passed, including function bodies,
volatility, grants, RLS, columns, constraints, indexes and triggers:

| Object category | Verified count |
| --- | ---: |
| Application tables | 34 (29 public, 5 private), all RLS enabled |
| Columns / constraints | 278 / 179 |
| Indexes / RLS policies | 97 / 101 |
| Triggers / selected application functions | 30 / 46 |
| Table-role grant entries | 102 |
| Private buckets / sequences | 2 / 2 |
| Enums / money domains | 4 / 1 |

The two new tables are private database rate limits and order notifications. Their
browser grants are revoked. Existing public/owner/admin RLS is preserved. Both
`catalogue` and `invoices` Storage buckets remain private.

## 3. Cart architecture

Guest/account database bags support add, remove, quantity edits, variant replacement,
persistence/restoration, count indicator, empty state and continued browsing. Every
mutation resolves actual variant/publication/stock/current prices. Observed unit
prices detect changes requiring explicit acknowledgement. Unavailable items remain
visible with actionable errors. Decimal money crosses the server boundary as text.
Read endpoints never create bags; explicit mutation resolves/merges them.

## 4. Guest and authenticated customers

Guest credentials contain 32 random bytes, stored as SHA-256 hashes in the database
and HttpOnly/Lax cookies. Order cookies are scoped to their private order path.
Secure applies with HTTPS canonical configuration. Order recovery requires a UUID
and private code submitted by POST; order numbers/email alone grant no access.
Account orders require the verified owner. Guest credentials cannot authorize an
account order after logout. Login/callback merges bags; registration uses existing
Supabase Auth and never creates admin membership. No email-based order claiming.

## 5. Checkout flow

Responsive contact, fulfilment, review and summary sections validate required
details, conditional delivery address, promotions and explicit reviewed totals.
Pickup costs zero; current quote/delivery/discounts are server-calculated. Atomic
checkout repeats checks under locks. Stable submission UUIDs prevent duplicate
orders; financial fingerprints detect quote changes. Errors preserve entered
details. Without a real adapter both the form and server reject placement before
creating an order, stock hold or external payment.

## 6. Delivery configuration

Admin settings edit default LKR 400.00 delivery, pickup instructions, district zones,
fees/free thresholds and hold TTL (initial 900 seconds, allowed 60–1800). Zone matches
are case insensitive; most-specific district list wins, then UUID ties. Existing
orders retain their saved fees, seller/customer/address snapshots and deadlines.
No invented district zones or pickup instructions were committed.

## 7. Reservation architecture

Checkout locks the cart and deterministic product/inventory/variant sets plus
configuration/promotion, then creates order/items/discounts, hold and pending payment
attempt in one transaction. Insufficient items roll back everything. Idempotent
retries return the same order/hold. Availability ignores expired holds immediately;
server reads additionally close/release bounded batches of expired pending orders.
Cancellation/failure releases active holds; verified capture consumes once. No
browser timer or permanently reserved counter is relied upon.

## 8. Independent-connection concurrency results

`npm run test:concurrency -- jaeyyqkkddzunxxtxwkb` passed on the real hosted PostgreSQL
engine. To respect retention constraints and leave no business fixtures, it installed
the actual migration SQL with namespace substitutions in four newly generated,
unexposed validation schemas. A temporary service-only RPC used independent
PostgREST connections; an observer confirmed distinct PostgreSQL backends and an
actual inventory-row lock wait. This is real database concurrency, with isolated
schema copies rather than live business inventory rows.

- Final unit: one checkout reserved it; its overlapping competitor waited and was
  rejected cleanly. After verified capture, on-hand stock was zero, never negative.
  Latest backend PIDs were 1177423 and 1177427.
- Retrying the winner returned the same order, with no duplicate hold.
- Concurrent duplicate verified payment delivery caused one stock decrement and
  one invoice.
- Two concurrent two-variant orders with two units per variant both reserved
  atomically; concurrent verified captures succeeded without overselling.
- A multi-item attempt combining available and exhausted variants left no partial
  reservation items.
- Concurrent orders had distinct numbers; the three captured orders had exactly
  three distinct invoices.

All four schemas and the temporary wrapper were removed and absence verified.
No live business table, sequence, Auth identity or Storage object was used for
those concurrency fixtures. No deadlock occurred in the tested overlapping cases;
this does not establish load/performance behavior for every possible workload.

## 9. Payment abstraction and provider requirements

Server-only initiation uses the persisted attempt key, a 60-second lease and an
allowlisted HTTPS redirect. Uncertain timeouts remain pending/manual review. Raw
webhook processing delegates documented signature verification to the adapter,
then checks the typed result and database provider/reference/order/amount/LKR.
Event ID/body-hash replay guards are transactional. Browser return fields are
ignored as payment proof. Paid invoice/stock consumption happens only on verified,
timely capture. Late capture goes to refund review without overselling or invoice.
Verified refunds deduplicate references and cannot exceed captured funds.

The production registry is empty. HMAC fixtures test signatures and real SQL
processing only in tests. KOKO official merchant onboarding was checked; no official
API specification/credentials were present, so no endpoint was fabricated. External
reconciliation/refund execution still needs the selected provider. See the exact
[provider checklist](payments.md). No COD, bank-transfer checkout, proof uploads,
card data collection, fake paid redirect or marketing mail was introduced.

## 10. Order creation and statuses

Orders preserve product/brand/colour/size/SKU, unit/regular price, quantity,
discounts, delivery/total, customer/address/fulfilment and seller snapshots. Original
immutability triggers automatically protect new snapshot columns. Payment attempts
retain provider/references. Order state is separate from unpaid/pending/paid/failed/
refund_pending/partially_refunded/refunded. Only paid orders can progress through
allowed fulfilment transitions. Eligible paid cancellation/rejection flags review;
it does not claim a refund was sent. Sold stock is not automatically restocked.

## 11. Invoice generation

Authorized paid-only PDF routes use immutable snapshots, exact total reconciliation,
LOHAS branding, seller/buyer contact, numbers/date, address/pickup, item variants,
quantity/prices, discounts, delivery/total and payment state. Local licensed Noto
Latin/Sinhala/Tamil fonts support tested multilingual content. Pagination, snapshot
attachment and altered-total rejection passed. Snapshot edits to the catalogue
did not change invoice values. The generated PDF and mobile screenshots were
visually inspected. No invoice file was publicly published or stored for fake orders.

## 12. Administrator integration

Orders list/search/pagination, details, customer/fulfilment information, saved items,
payment references, hold outcome, paid invoice download and permitted statuses are
functional. Settings save actual configuration. Server guards and SQL membership
checks reject ordinary customers even with a supplied admin actor field. Persistent
alerts, 15-second polling, idempotent acknowledgement and gesture-enabled sound
do not gate checkout. Real positive admin login remains untested because no admin
identity was selected or created; isolated browser/database admin fixtures passed.

## 13. Security validation

Secret/publishable naming is preserved. `.env.local` is ignored and `.env.example`
contains no credentials. The audit found no privileged public variables and no
configured secret occurrences in source/artifacts or 37 client build files. The
workspace has no Git repository, so committed-history auditing is unavailable.

Anonymous commerce RPCs and private order/table access were denied on the real API;
SQL verified service-only invoker functions and private grants. Guest ownership,
account ownership, forged admin inputs, origin checks and invoice restrictions were
tested. Private schemas remain unavailable through REST. Live Storage signed
round-trips passed with anonymous/customer download/signing denied; probes were removed.

Live password sign-in/out, getUser verification, refresh-token rotation, server-action
cookies, protected routes and actual proxy refresh were rerun successfully with two
temporary customers. Metadata could not grant admin authority. Hosted Auth currently
allows signup/email, with email confirmation required. Real email/PKCE delivery and
deployed HTTPS cookies were not exercised.

Remote SQL lint now reports zero warnings/errors. Advisors report zero errors and
23 existing warnings: the platform-owned `rls_auto_enable` helper's anon/authenticated
SECURITY DEFINER execution (2), and intentional overlapping permissive SELECT policies
(21). These pre-existing objects were not changed. No new commerce definer/grant
warning was introduced. Database rate limits are persistent/atomic and fail closed;
trusted forwarding must be configured correctly before scaling outside Vercel.

## 14. Commands and results

| Command/check | Outcome |
| --- | --- |
| `npm run lint` | Passed, zero warnings. |
| `npm run typecheck` | Passed with official generated types. |
| `npm test` | 62 passed, zero failed/skipped; actual migrated PGlite transaction/role tests, payment fixture boundary and PDFs. |
| `npm run test:browser` | All 8 passed; admin/catalogue/storefront regression plus cart, checkout, order and invoice flows. |
| Browser axe WCAG A/AA/2.1 AA checks | Zero violations on tested desktop/mobile storefront and mobile commerce views; 390px overflow checks passed. Not a full manual accessibility certification. |
| `npm run test:concurrency -- <ref>` | Independent hosted connections: final-unit race, duplicate capture, multi-variant races, partial failure and unique numbers passed. |
| `npm run commerce:validate -- <ref> [local-origin]` | Actual installed schema assertions rolled back; 21 integration/production HTTP boundary checks passed with origin. |
| `npm run storefront:validate -- <ref> <local-origin>` | Real catalogue contracts, private Storage round-trip, production routes/media-denial and cleanup passed. |
| `npm run supabase:validate -- <ref> <local-origin>` | Live Auth/session/proxy/RLS/Storage and rolled-back stock/snapshot regression passed; customer and Storage cleanup confirmed. |
| CLI migration list, dry runs and pushes | Ten matching history entries, three Phase 2C migrations applied; no seed/reset. |
| `npm run db:types:remote -- <ref>` | Official types saved after semantic verification. |
| `npm run supabase:verify-schema -- <ref>` | Exact manifest match, including volatility. |
| CLI `db lint ... --fail-on warning` | Empty results, passed. |
| CLI `db advisors ... --fail-on error` | No errors; 23 documented pre-existing warnings. |
| `npm run build` | Optimized production build passed; local `next start` HTTP checks passed. |
| `npm run env:audit -- --build` | Passed; no secrets found outside ignored environment, Git-ignore verified. |
| `npm audit --audit-level=low` | Zero vulnerabilities. Compatible cross-spawn security update retained in lockfile. |
| Final read-only cleanup inspection | Zero products/orders/carts/invoices/reservations/notifications; zero validation Auth users, Storage files, namespaces or wrappers. |

Raw verification logs and screenshots are ignored under `artifacts/`. Cloud SQL
test allocations leave legitimate sequence gaps; private hashed rate-limit rows
from real endpoint checks remain intentionally. No fake business records remain.

## 15. Known limitations

- No real payment provider, KOKO, external refund execution or reconciliation worker.
- Live purchasing is unavailable until real sandbox verification and registration.
- Positive real admin workflow, actual confirmation-email delivery and deployed
  HTTPS/cookie/domain behavior remain unverified; fixture equivalents are distinguished.
- Alerts are persisted dashboard notifications, not email/SMS delivery.
- Expiry is logically enforced immediately; persisted cleanup is bounded/on traffic.
- Zero-total promotional orders are rejected under the positive-payment invariant.
- PDF fonts cover tested Latin/Sinhala/Tamil content, not all Unicode scripts.
- No load test, legal tax certification, recovery drill or production deployment.

## 16. Exact manual configuration required

1. Select the card provider and obtain official merchant/API/signature/refund docs,
   LKR capability and sandbox credentials. Implement/register its server-only
   adapter and validate the complete real sandbox matrix in [payments.md](payments.md).
   Obtain separate official KOKO merchant integration details if desired.
2. Configure real HTTPS `APP_URL`, exact Supabase Site URL/callback redirects,
   confirmation/SMTP and intended hosted password policy. UI registration already
   requires 12 characters. Test delivered email/PKCE and Secure cookies on that host.
3. If no authorized admin exists, the owner must choose the intended Auth identity
   and follow the existing [manual provisioning runbook](admin-catalogue.md).
4. Set actual delivery zones, pickup instructions and reservation TTL in admin
   settings; confirm legal seller/tax/invoice details and numbering requirements.
5. Assign refund/late-capture/reconciliation/alert ownership, configure trustworthy
   proxy forwarding where applicable, and confirm backup/recovery/monitoring before
   a separately authorized deployment. Do not enable purchasing by adding a fake adapter.

## 17. Recommended next phase

Implement and validate the selected official hosted card adapter, reconciliation
and refund operations; then verify real admin, email and HTTPS flows in a staging
deployment with approved legal/business configuration. The tested foundation is
ready for that work. A paid commerce launch is not yet ready.
