# Store management and customer operations

Phase 2D extends the existing catalogue, configuration and commerce infrastructure.
The [completion report](phase-2d-report.md) records local versus real Supabase
verification. Payment integration remains postponed and purchasing stays disabled.

## Promotions

Use `/admin/promotions` to create, edit or deactivate codes. Configure name,
description, fixed LKR or percentage discount, start/end instants, minimum products
subtotal, optional maximum discount and usage limit. Money inputs use two decimal
places. Dates in the editor use Sri Lanka time (UTC+05:30), persisted as instants.

The existing `promotions`/`promotion_products` model supports store-wide or selected
product eligibility. It does not have independent category/brand promotion rules;
no second discount engine was added. An empty product selection means store-wide.
Checkout still resolves catalogue prices, scope, timing, caps and usage in the
original locked quote/checkout functions. Product sale prices remain separate.

The list shows inactive, scheduled, active or expired state and committed/live
redemptions. Deactivation requires confirmation and retains historical references.
Orders keep their immutable discount snapshots after promotion edits. The preview
shows customer copy/rules; `/offers` shows eligible current offers, with checkout
eligibility and usage rechecked before any future order can be placed.

## Homepage

Use `/admin/homepage`. With no saved configuration, public pages retain their
existing default collections. Choose **Customize existing homepage sections** to
materialize those current defaults atomically, then edit their visibility, titles,
descriptions, order and limits. Setup refuses to overwrite existing configuration.
Alternatively create a custom configuration; only its active sections will appear.

Supported sections are text, category/product collections and the existing
`featured-brands` strip. Choose new arrivals, featured products, genuine best
sellers, deals or limited stock; optionally filter category/brand, curate product
IDs or choose featured brands. Curated products take precedence over the automatic
collection, while publication/category/brand filters still apply. Draft/archived
products never become public because they were selected here. Empty brand selection
means all active brands. The first 12 active sections render, with 1–12 items each.

Use Move up/down to persist section order. Delete requires confirmation; deactivation
is useful for retaining a future section. If all configuration rows are deleted,
the original fallback collections return. The fixed editorial hero, category
navigation block and store-visit block keep the existing visual identity; this is
a section editor, not a general page-builder or theme editor. Public reads are
dynamic and require no code deployment after an authorized configuration save.

## Banners and private media

Use `/admin/banners` to create a draft with title, supporting text, alt text, local
destination, optional start/end schedule and ordering. Save the draft, then upload
its image before activation. One responsive image is supported by the existing
model; separate desktop/mobile assets are not added.

JPEG, PNG, WebP or AVIF files must match their extension, decode successfully,
contain at most 40 million input pixels and be at most 8 MB. Animated/invalid files
are rejected. The existing image normalizer strips metadata, caps dimensions and
encodes WebP. A server-generated unique object key prevents accidental overwrites.
An intent is queued before uploading; successful attachment cancels it. Replaced
or deleted assets use the original durable cleanup queue, now checking both product
and banner references before deletion. Failed/crashed uploads remain eligible for
delayed cleanup; use the existing admin image-cleanup retry control if needed.

The editor previews drafts through a guarded, private/no-store binary route. Only
active, currently scheduled banners and their images are publicly authorized.
Neither management JSON nor public projections expose object paths. Browser roles
retain eligible banner metadata but cannot SELECT `storage_path`. Both buckets
remain private; service credentials never reach the browser. External, protocol-
relative and backslash/whitespace banner destinations are rejected.

## Business and public content

`/admin/settings` now includes business name, address, phone, optional contact
email, WhatsApp number, Google Maps URL, Instagram/Facebook URLs, opening hours and
About/Contact titles/copy. Delivery and reservation controls remain alongside them.
Business edits exclude existing delivery/payment settings and historical snapshots.

Blank WhatsApp uses the supplied store phone; calls still use the store phone
independently. Blank Maps uses a directions search for the configured address.
Optional social/email fields stay absent until supplied. Each day's hours can be
not supplied, closed or a same-day opening/closing interval. Missing hours display
“Contact us to confirm”; no schedule or social identity is invented. Overnight
intervals are not modeled. About/Contact content is plain escaped text, not HTML.
Use only business-approved descriptions and avoid unsupported sourcing claims.

Stale edit stamps reject overwriting changes from another browser. Reload the
latest record before retrying; form values remain after validation/save errors.
Uploads refresh only their saved image/stamp, retaining other unsaved form fields.

## Customer accounts and private orders

The header/footer link to `/account`; anonymous users redirect to login before
streaming the account loading screen. Login links registration and guest tracking.
Existing Supabase password/confirmation/session/sign-out flows and guest-bag merge
remain in use. Actual email delivery/HTTPS callback behavior must be configured and
verified on the intended host; test fixtures do not prove delivered email.

Accounts now edit profile name/phone and see paginated owned order history (12 per
page). Profile writes derive user ID from verified Auth, reject submitted owner IDs
and use the session client/RLS. Profile edits never rewrite existing order details.
History explicitly filters the owner and retains RLS; money is projected as text.
Details and eligible paid invoices reuse the original protected order/PDF routes.
No guest order is attached merely because its email matches an account.

Guest tracking remains `/orders/access`, requiring the private UUID and high-entropy
code. No sequential number/email lookup, public access-code listing or new recovery
bypass was introduced. See [commerce operations](commerce.md).

## Validation

```powershell
npm run check
npm run test:browser
npm run db:types:remote -- jaeyyqkkddzunxxtxwkb
npm run supabase:verify-schema -- jaeyyqkkddzunxxtxwkb
npm run store:validate -- jaeyyqkkddzunxxtxwkb
npm run env:audit -- --build
npm audit --audit-level=low
```

The manifest now compares table **and column** grants, including private banner
paths. `store:validate` executes installed management RPC assertions in a rollback;
its test membership/Auth rows never commit or create a real Auth account/session.
It checks the anonymous API boundary and confirms validation records are absent.
It needs the authenticated CLI and existing ignored server environment, never pasted
credentials. Do not run mutating cloud validators automatically in CI.

For production HTTP, build and start the local server on port 3100, then add
`http://127.0.0.1:3100` to `store:validate`. The existing `supabase:validate` also tests
live Auth, proxy refresh, customer RLS and the new profile API with temporary users
removed afterward. It does not create a persistent admin. Its historical stock
summary concerns its own checks; the separate `test:concurrency` command supplies
the real simultaneous stock-race evidence.

Before release, the owner still supplies real opening hours/social links/copy,
provisions the intended administrator through the existing manual runbook, verifies
the real admin session and email/HTTPS environment, and performs deployment checks.
No gateway, KOKO, COD, bank-transfer checkout or fake payment path is enabled here.
