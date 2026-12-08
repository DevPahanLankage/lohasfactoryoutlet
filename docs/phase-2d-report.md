# Phase 2D completion and verification

Validated **8 December 2026, Asia/Colombo**, in the existing checkout and against
Supabase `jaeyyqkkddzunxxtxwkb`.

**Outcome:** store management and customer account flows are implemented and verified.
Real purchasing remains disabled. No payment provider/KOKO, fake payment path, COD,
bank-transfer checkout or card-data collection was added. Nothing was deployed.
No persistent administrator or business fixtures were created.

## 1. Features present before Phase 2D

The code, not only previous reports, was inspected before implementation: ten
migrations, generated types, grants/RLS, Supabase factories, Auth actions/proxy,
catalogue/media services, admin routes, checkout/stock/payment/invoice services,
storefront components and existing tests.

The existing promotion engine already enforced fixed/percentage discounts, product
eligibility, timing, minimum/cap and redemption limits. Its admin page was a
placeholder. Homepage sections and scheduled banners already had public read
projections, but no management screens. Store settings held core business details
and working delivery/hold controls. Customers already had registration/login,
session refresh/sign-out, secure guest order access, ownership checks, paid PDFs
and cart merge, but the account page was a placeholder without profile/history.

All of those working foundations were reused. There is no duplicate client factory,
discount engine, catalogue engine, order system, table set or payment implementation.

## 2. Features implemented

- **Promotions:** view/create/edit/deactivate, name/copy, exact discount rules,
  product scope, dates, minimum/cap/usage, current state/redemption display and
  customer preview. `/offers` shows only eligible current offers. Checkout remains
  the authoritative eligibility/pricing boundary and historical discounts stay fixed.
- **Homepage:** visibility, titles/descriptions, order, curated products/brands,
  category/brand filters, supported automatic collections and item limits. An
  explicit atomic setup preserves the existing six default collections; it refuses
  to overwrite saved configuration. Dynamic reads reflect changes without redeploy.
- **Banners:** draft/create/edit/activate/deactivate/delete, upload/replace, alt/copy,
  safe destinations, schedules, ordering and authorized preview before publication.
  Existing image normalization and durable cleanup now handle banners too.
- **Business/public content:** store name/address/phone, independent WhatsApp,
  optional email/Maps/social links, each day's hours and plain-text About/Contact
  titles/copy. Unknown data remains unset or uses a stated fallback. Delivery/hold
  settings remain functional and historical snapshots remain protected.
- **Accounts:** editable owned profile, paginated private order history, existing
  protected detail/invoice routes, loading/error/empty states, discoverable account/
  signup/guest tracking links and preserved cart merge/sign-out.
- **Reliability/accessibility:** stale edits reject overwrites, validation keeps
  inputs, destructive controls confirm, setup/order changes are atomic, uploads
  retain retryable intents, and mobile/keyboard/contrast issues found by tests were
  corrected. Authentication precedes the account loading boundary so anonymous
  production requests retain a real HTTP redirect before streaming.

## 3. Main files and components changed

| Area | Main locations |
| --- | --- |
| Management contracts/defaults | `src/features/store/contracts.ts`, `homepage.ts` |
| Guarded services | `src/features/store/server/services.ts` |
| Management and offer UI | `src/features/store/components/store-manager.tsx`, `offer-card.tsx` |
| Admin routes | `/admin/promotions`, `/admin/homepage`, `/admin/banners`, `/admin/settings`, `/admin/api/store/*` |
| Public content | Storefront homepage/About/Contact/Offers, `public-shell.tsx`, account navigation |
| Customer data/UI | `src/features/orders/server/account.ts`, `profile.ts`, `profile-form.tsx`, `/account`, `/account/profile`, customer layout/loading |
| Shared presentation | `src/app/management.css`, admin navigation/heading contrast; existing editorial styles retained |
| Database verification/types | Three migrations, `validate-store-management.sql`, expanded grant manifest, type generator/checker and official `src/types/database.ts` |
| Tests/tooling | Store transaction tests, six browser journeys, local fixture extensions, `store:validate`, live profile checks in the existing Auth validator |
| Documentation | [Operations runbook](store-management.md), this report, README and current database/security/storefront/admin notes |

## 4. Database changes and application

Initial remote access failed with database timeout/DNS errors. No database change
was attempted then. Once reachable, a read-only comparison confirmed an **exact
Phase 2C schema match**, ten matching applied migrations and no conflicting columns
or new RPCs. No products/orders/promotions/banners were present in preflight.

Each following additive migration was reviewed in a dry run before application:

| Migration | Purpose |
| --- | --- |
| `20261208090338_store_management.sql` | Promotion/banner descriptions; nine business/content fields; guarded data/mutation/banner-asset RPCs; edit stamps; shared safe image cleanup; extend existing public projections/curation. |
| `20261208093133_banner_private_paths.sql` | Restrict browser SELECT to banner metadata, excluding raw private object locations. |
| `20261208093656_homepage_defaults.sql` | Atomically materialize existing homepage defaults only when no configuration exists. |

No reset, seed, schema recreation, destructive data rewrite or financial-function
replacement was run. Applied migrations were not edited afterward. All **13**
migration-history entries align. No new tables or order/payment states were needed.

Official remote types were regenerated and checked against migration introspection:
29 public tables and **37 public application RPCs**. The bootstrap model was updated
to match current official `NonNullable<Json>` and empty-argument type output; semantic
comparison remains strict and now identifies mismatched tables/functions explicitly.

The final exact manifest verifies 34 RLS-enabled application tables, 289 columns,
187 constraints, 97 indexes, 101 policies, 34 triggers, 51 selected application
functions, 102 table-role grant entries, **867 column-role grant entries**, two private
buckets, two sequences, four enums and one money domain. Function source, volatility
and authorization grants are included in the comparison.

## 5. Security and RLS

Existing row policies and financial snapshot triggers remain intact. New management
RPCs are `SECURITY INVOKER`, have empty search paths, revoke PUBLIC/anon/authenticated
execution and require service-role access plus repeated live admin membership.
Server services derive the actor from verified Auth; supplied actor IDs are ignored.
No public admin-registration or role-assignment endpoint exists.

Management mutations validate server inputs. Banner files are bounded before
multipart parsing, checked by real decoding, normalized and assigned unique private
object keys. Cleanup checks product and banner references and protects in-flight
uploads. JSON projections and draft previews never expose object locations.
An older direct banner table grant was found during review and narrowed to public
metadata columns; actual anonymous raw-path reads now return permission denied.
No public bucket or signed-link authorization shortcut was introduced.

Profile/history uses the original session client, explicit owner filters and RLS.
Profile forms cannot submit another owner. Guest access remains a private UUID/code
capability, account orders require the actual account owner, and email matching never
claims guest orders. Existing invoice/payment verification rules are unchanged.
Sensitive writes retain origin checks, database rate limits and private/no-store
responses. Business copy is rendered as escaped plain text; social/Maps hosts and
banner destinations are validated.

The environment audit found no configured secret in source/artifacts or 38 client
build files. `.env.local` remains ignored and unchanged; `.env.example` contains no
credentials. This workspace is not a Git repository, so commit-history inspection
was unavailable. No secret values are reproduced here.

## 6. Tests and actual results

| Check | Final result |
| --- | --- |
| ESLint | Passed with zero warnings. |
| Next type generation / strict TypeScript | Passed with official remote types. |
| Unit/database tests | **72 passed, zero failed/skipped**, including ten new management/profile/security/default-setup tests against actual migrated PGlite SQL. |
| Browser/E2E | **14 passed**, including six new journeys and all eight existing regressions. |
| Automated accessibility | No WCAG A/AA/2.1 AA violations on tested management editors, mobile settings/account/contact, offers and existing storefront screens. Keyboard focus and 390px overflow checks passed. |
| Production build | Optimized Next.js build passed. |
| Production HTTP | Management/public routes, anonymous account redirect, protected management/profile endpoints and disabled purchasing passed on local `next start`. |
| Official types | Remote generation and strict semantic comparison passed. |
| Remote schema / migration history | Exact manifest and all 13 migration entries match. |
| Remote SQL lint | Zero warnings/errors (`--fail-on warning`). |
| Supabase advisors | No errors. The same 23 existing warnings remain: two platform `rls_auto_enable` execution warnings and 21 intentional overlapping permissive SELECT-policy warnings. No new management security warning. |
| Security/environment audit | Passed; no privileged public variables or configured-secret occurrences outside ignored environment. |
| Dependency audit | Zero vulnerabilities after the compatible minimatch transitive patch. |

The browser journeys verify promotion validation/edit/deactivation and public copy;
homepage default customization, curation/order/visibility; image upload/replacement,
private preview, schedules/deletion/unsafe-link rejection; persisted business copy/
hours; management keyboard/mobile accessibility; and registration confirmation,
password login with guest-bag restoration, profile reload, owned history/PDF access,
cross-customer rejection and logout. Fixture Auth confirms application flows, not
real delivered email. No fixture payment adapter is registered in production.

## 7. Real Supabase validation

`store:validate` ran installed management RPC assertions inside a rollback: actual
membership checks, promotion create/edit/deactivate and stale-edit rejection,
default setup where unconfigured, section visibility, banner intent/attachment and
time checks, settings-to-public projection, path redaction and permission guards.
Temporary test Auth/membership rows existed only within that transaction; no real
Auth signup/session or persistent admin was created. Actual anonymous REST checks
confirmed all four new RPCs are denied, private banner columns are denied and public
metadata remains readable. The production variant adds the HTTP boundary checks.

The existing live Auth validator also passed password sign-in/out, getUser, token
rotation, proxy refresh/cookies, protected routes, customer RLS, metadata escalation
rejection and private Storage access. Added live checks saved/restored the profile
through the real account API and rejected owner spoofing and cross-origin changes.
Temporary customer Auth users and their profiles were removed afterward.

Private Storage upload/signed-download/anonymous-denial checks and current public
catalogue contracts passed; Storage probes were removed. The real application
commerce rollback validator passed exact-money, ownership, stock, replay, invoice
and snapshot checks after the management changes. The separate hosted concurrency
suite also passed: distinct backends 7904/7906, observed inventory lock wait, one
winner for the final unit, idempotent retry/duplicate capture, two multi-variant
successes, partial-failure rollback and unique orders/three invoices. It used newly
generated unexposed schema copies, then verified their removal; business inventory
was untouched. Subsequent banner/default-configuration changes do not alter stock.

Final read-only cleanup inspection confirms no test business records, Auth users,
membership, Storage probes, validation schemas or wrappers remain. Sequence tests
can leave normal numbering gaps; hashed endpoint rate-limit rows remain by design.
Logs/screenshots under ignored `artifacts/` record the executed results.

## 8. Limitations and manual configuration

- Positive **real administrator session** and deployed administrator workflow were
  not exercised because no real identity was selected. SQL authorization and local
  end-to-end admin fixtures passed; these are distinct checks.
- Delivered confirmation email/PKCE, SMTP, real HTTPS/domain cookies and deployment
  behavior remain manual. Hosted password policy should match the intended policy;
  the registration UI requires at least 12 characters.
- The owner must supply actual opening hours, approved copy, contact email and social
  links. None were invented or seeded. Same-day hours are supported; overnight
  intervals are not modeled.
- Promotions support existing store-wide/product scope, not independent category/
  brand rules. Banners use one responsive image, matching the current architecture.
- The editor manages configured homepage sections (first 12 active, 1–12 items each);
  the fixed editorial hero/category-introduction/store-visit structure remains.
- Tests cover defined transactions/journeys, not arbitrary load, full manual
  accessibility certification, backup recovery or legal invoice/tax compliance.
- Payments, external refund/reconciliation operations and KOKO remain postponed.
  Checkout cannot place a real order without a selected verified adapter.

## 9. Before deployment

The owner should provision the intended administrator using the existing explicit-
identity runbook, review actual content/settings, set the canonical HTTPS `APP_URL`,
configure exact Supabase Site URL/callback redirects and email delivery, then verify
real admin/customer sessions on the staging host. Confirm trusted proxy forwarding,
backups, monitoring and invoice/business details. Keep purchasing disabled during
these checks. Deployment is a separate step and was not performed here.

## 10. Recommended next phase

Complete remaining store content and staging operational acceptance first. Keep
gateway work for the agreed final development stage, using official selected-provider
documentation/merchant details and real sandbox verification. The implemented
management/account features are ready for that staging review; this report does
not claim a deployed store or operational payment integration.
