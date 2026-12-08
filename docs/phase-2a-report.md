# Phase 2A completion report

Implemented and validated on 24 November 2026 in the existing Next.js repository
and linked Supabase project `jaeyyqkkddzunxxtxwkb`.

## Administrator provisioning

The existing Supabase Auth/private membership architecture is retained. A guarded
`admin:grant` CLI bootstrap requires an explicit confirmed Auth user UUID, validates
the linked project and serializes the initial membership grant. It refuses to add
a different administrator when one already exists. Auth identity creation remains
the owner's explicit Supabase Auth Dashboard step. No real administrator identity
was chosen or provisioned automatically. Admins sign in through the existing login
flow and are redirected to `/admin`; customer sign-in continues to `/account`.
Sidebar sign-out uses the existing Auth action.

## Admin dashboard and catalogue UI

- Responsive charcoal sidebar, ivory workspace, clear page headers, actual product
  counts, recent updates and empty/loading/error states.
- Navigation for Overview, Products, Categories, Brands, Inventory, Orders,
  Promotions and Store settings. The final three are labelled later-phase pages.
- Product listing with name/slug search, brand/status filtering, pagination, signed
  thumbnails, status, sale/regular prices and featured indication.
- Product create/edit, publish/unpublish, featured flag, exact LKR regular/sale
  pricing, categories/brand assignment, manual descriptions and unsaved preview.
- Safe product deletion: physically deletes an unused zero-stock graph, otherwise
  archives it to preserve stock and all cart/reservation/order references.
- Category/brand management including edit/deactivate/delete; parent categories
  reject cycles and referenced taxonomy cannot be removed. A dedicated Sizes
  manager supplies product variant options from Supabase.
- An optional explicit starter-taxonomy CLI imports only the brief's category and
  brand examples, preserving existing slugs. It was not run on the live project.
  There is no seeded product data, footwear category or fabricated statistic.

## Variants and inventory

The original product-colour/size/variant/inventory tables are reused. Administrators
can add/remove unused colours and sizes, edit per-combination SKUs, set zero or
positive integer stock and deactivate variants. Duplicate combinations/SKUs, unsafe
removals, historical SKU/re-key changes and live-reservation-breaking changes fail.

Dedicated inventory shows product, brand, colour, size, on-hand/reserved/available
quantities and stock state, with search, filters and pagination. The low-stock
threshold defaults to 5 and is editable in Inventory. All stock mutation paths
respect live holds. Product saves check their revision and originally displayed
stock; individual stock updates check a timestamp. External stock consumption
cannot be overwritten by an unrelated stale product edit.

## Image implementation

The existing private catalogue bucket is used for multiple general/colour galleries,
main selection, ordering, metadata editing, replacement and deletion. Inputs have
MIME/extension/8 MiB checks, bounded multipart parsing and actual Sharp decoding;
supported still images are normalized to metadata-free WebP, with a pixel limit
and bounded dimensions. The UI provides local/signed previews, upload progress,
processing states and recoverable errors. Signed previews last ten minutes.

A new private outbox registers upload intents and transactionally queues replaced
or deleted paths. Successful records clear intents; abandoned uploads become
eligible after 15 minutes. Cleanup excludes referenced files, runs after mutations
and can be retried from Overview. Both buckets remain private. The published
product's last image cannot be deleted until the product is unpublished.

## Database and security

Three additive migrations were created through the pinned CLI and applied in order:

1. `20261124113426_admin_catalogue.sql`: featured/sale/revision fields, positive price
   constraint, main image selection, configurable stock threshold, private cleanup
   outbox and guarded transactional admin RPCs.
2. `20261124120313_catalogue_upload_intents.sql`: durable pre-upload registration and
   delayed cleanup for interrupted requests.
3. `20261124120847_catalogue_inventory_concurrency.sql`: compare original stock under
   the inventory lock to prevent stale metadata saves from restoring consumed stock.

The three original Phase 1 migrations were not edited. No second inventory/auth
system was created. All existing RLS and private Storage policies remain intact.
New RPCs are SECURITY INVOKER, executable only by `service_role`, and recheck the
verified actor's live admin membership. No browser performs privileged writes.
Membership modification remains database-owner-only; service gets SELECT only.
The original clients/guards are reused, with a JSON-error guard mode for the upload
API. Upload CSRF checks use the configured canonical origin rather than an internal
reverse-proxy URL. Secret values are not printed or sent to client code.

The inventory deletion trigger now permits only never-referenced zero-stock rows;
it still rejects any cart/order/reservation reference and preserves the original
active-reservation quantity guard. All commercial snapshots remain immutable.

## Validation results

| Check | Result |
| --- | --- |
| Remote preflight | Existing catalogue empty, no conflicting fields/functions/outbox, no non-positive legacy prices |
| Migration application | Three new migrations applied; no reset, destructive rewrite, seed or unrelated policy change |
| Remote manifest comparison | Exact match: 32 tables (29 public/3 private), 255 columns, 172 constraints, 91 indexes, 101 policies, 30 triggers, 22 application functions, 2 private buckets |
| Official database types | Regenerated from the actual project and checked semantically against migrations |
| Offline regression tests | 28 tests passed, including admin/customer denial, products, publication, taxonomy, uniqueness, stock, references, image validation and upload intents |
| Chromium browser tests | 2 end-to-end scenarios passed: access denial plus full admin desktop/mobile workflow, including preview, multi-image upload, main/order/replace/delete, publishing, stock and cleanup |
| Real Supabase validator | Passed actual Auth, customer isolation, private Storage and transaction-local admin/catalogue/stock/safe-deletion assertions; fixtures rolled back/removed |
| Remote SQL lint | No schema errors |
| Lint/type checking/production build | Passed |
| Environment/dependency audits | No configured privileged secret found across 145 scanned files, including 24 emitted client bundle files; `npm audit` reports 0 vulnerabilities |

Browser scenarios use isolated in-memory PostgreSQL and local Auth/Storage test
endpoints with the actual Next application and server actions. They do not bypass
application authorization or provision a live identity. SQL and HTTP Storage checks
also run against the real project. A transaction-local test membership is never
committed. The real administrator's password/MFA/deployed browser flow still needs
the owner-selected account to exist.

Final local commands passed: `npm run db:types:foundation -- --check`,
`npm run test:browser`, `npm run check`, `npm run env:audit -- --build` and
`npm audit`. Remote verification used `db:types:remote`, `supabase:verify-schema`,
`supabase:validate -- <project-ref> --catalogue`, migration history and SQL lint.
The browser regression also checks that the 390-pixel mobile viewport has no
document overflow while the product table scrolls within its container.

`.env.local` remains ignored and unchanged; the example contains placeholders.
There is no Git repository in this checkout, so committed-file/history inspection
is not applicable. The working files and emitted browser bundles were scanned.

## Files and infrastructure

Added `src/features/admin` for input/output contracts, server queries/actions,
image normalization and UI components. Added the admin pages and image API route,
shared public shell/group layouts, three migrations, provisioning/starter scripts,
admin validation SQL, database/image/browser tests and Playwright configuration.
Updated existing auth guards/actions, generated types, schema-verification tooling,
global admin styles, CI and documentation. Added pinned Sharp as a direct image
validation dependency and Playwright as a development test dependency. The public
holding content and existing client factories are retained.

## Required manual setup

Follow [the administrator runbook](admin-catalogue.md) to create/confirm the actual
Auth identity and run `admin:grant` with its UUID. Then sign in and create genuine
categories/brands/sizes/products, or explicitly import the optional starter taxonomy.
For deployment configure canonical HTTPS `APP_URL`, Auth redirects, password policy,
email delivery and MFA as recorded in Phase 1.5. No Vercel deployment was requested
or performed. Keep the server secret in ignored local/deployment configuration.

## Known limitations

- The real administrator is not provisioned automatically. Positive real-account
  login/MFA remains a manual setup check; browser fixtures and transaction-local
  SQL membership verify the implementation without choosing an identity.
- File cleanup is durable but operator-driven; no scheduled worker was introduced.
  Abandoned upload intents wait 15 minutes, and retries process 20 jobs per batch.
- Signed gallery previews need a reload after expiry. Input still images are
  converted to WebP; original files/metadata and animated formats are not retained.
- Full shared-stock checkout race/deadlock testing remains later checkout work.
  Reservation guards, stale quantity/timestamp checks and independent order-number
  allocation have separate regression/integration coverage.
- Existing platform-helper and additive SELECT-policy advisor warnings from Phase
  1.5 are documented, preserved and not hidden by disabling policies.
- Orders, promotion campaigns, general settings editing, public storefront, cart,
  checkout, payments and invoice rendering remain outside this phase.

## Recommended Phase 2B

Build the public category/product browsing and detail experience using published
records, exact sale/regular prices, featured selection, colour-specific galleries
and accessible size/stock selection. Add a narrowly authorized public image-signing
or delivery service that checks publication before serving private catalogue media.
Keep checkout prices and availability authoritative on the server. Complete genuine
administrator setup before using the management tools for production data.
