# Phase 2B completion report

Implemented and validated on 30 November 2026 in the existing Next.js application
and Supabase project `jaeyyqkkddzunxxtxwkb`. No deployment or real product seeding
was performed. The real catalogue is empty, so the live site presents honest
empty states until the owner publishes genuine inventory.

## 1. Pages and components

- Editorial homepage, `/shop`, `/search`, `/categories/[slug]`, `/brands`,
  `/brands/[slug]`, `/products/[slug]`, `/about`, `/contact` and planned `/cart`.
- Shared warm ivory/charcoal design system, serif editorial headings, plain
  product grids, responsive header, database category navigation, search,
  account/bag entry points, footer and floating WhatsApp contact.
- Product cards, filter disclosure, pagination, gallery/lightbox, colour/size
  selectors, loading skeletons, missing-product and recovery states.
- Existing clients, Auth actions, admin workspace and catalogue query module are
  reused. The only new dependency is pinned development-only
  `@axe-core/playwright@4.14.1` for accessibility checks.

The text wordmark is a provisional treatment, not an invented approved symbol.
The self-hosted, attributed editorial photograph is labelled inspiration, not
LOHAS stock/premises. Actual product photos always come from database records.
Opening hours, social URLs, reviews and authenticity claims were not invented.

## 2. Homepage sections

The existing active, ordered `homepage_sections` records drive product, category
and plain-text sections. With no configuration, headings query genuine New
Arrivals, Featured Products, Exclusive Deals, Limited Stock, Best Sellers and
Featured Brands. Empty collections are hidden, apart from a useful new-arrivals
empty state. Brand fallback uses active database brands. Best Sellers requires
actual paid, non-cancelled order snapshots; no sales/reviews are fabricated.

The existing banner table supplies active, scheduled image/title/internal-link
promotions. The same schedule is checked again on image requests. Catalogue sale
prices define deals; checkout promotion-code eligibility is not presumed. Trusted
Dashboard configuration is documented; a new homepage/promotion editor was not
added to admin. The original store settings supply verified contact information.

## 3. Catalogue and filtering

Published-only, server-rendered catalogue with search, descendant categories,
brands, size, colour, minimum/maximum price, availability, five sorts and
24-record pagination. URLs preserve filters. Size and colour must match the same
variant. In-stock combination filters require positive sellable stock.

Cards show the main photo, manually entered name, active brand, regular/sale LKR
prices, exact discount percentage, featured indication and stock state. Inactive
taxonomy is omitted; draft/archived products are excluded even for admin sessions.

## 4. Product detail

Main/thumbnail galleries, native full-screen lightbox with keyboard navigation,
colour-specific images plus general detail images, accessible selectors, manual
description, brand links, exact pricing, enquiry and related published products.
Missing/broken images fall back without exposing Storage paths or server errors.
Colour changes reset the image index and size. Applicable sizes come from active
database variants. Existing variant price overrides are shown upon selection.

## 5. Availability

Sellable quantity subtracts active, unexpired reservation quantities from on-hand
stock. Raw inventory, reservations, SKUs and order/customer details are excluded.
Zero-stock sizes are disabled and crossed out. Selecting exactly one available
item displays the required red “Only 1 available!” message.

The no-store availability endpoint refreshes on load/selection, every 30 seconds
and tab return. Failed/withdrawn availability disables enquiries. A selection that
loses stock is cleared. These reads never reserve stock or promise checkout;
future checkout must remain server-authoritative.

## 6. WhatsApp enquiries

The configured store phone is normalized to international WhatsApp format. A
selected available variant produces the product name, colour, size, displayed
LKR price and canonical product URL in an encoded message. The customer opens
WhatsApp and sends it themselves. Nothing automatically sends a message, reserves
stock or creates an order. The separate floating contact link supports questions.

## 7. Database and private media

One additive migration, `20261130002921_public_storefront.sql`, was created through
the pinned CLI, checked against remote history/conflicts, dry-run and applied.
It adds three SECURITY INVOKER read-only RPCs and a partial published-price index.
No table, existing migration, RLS policy, private bucket or Auth system was replaced.

`storefront_catalogue` and `storefront_context` expose fixed public projections.
Only the server role can execute them. `storefront_image` checks publication and
image/colour ownership, or current banner scheduling. The media route accepts a
UUID and one of four bounded widths; arbitrary paths, buckets, unexpected query
parameters, invalid IDs and draft/withdrawn images are rejected.

The existing privileged factory signs the authorized catalogue path for 120
seconds, downloads it server-side and converts it to bounded, metadata-free WebP.
Signed Storage URLs and secrets never enter browser responses. Converted bytes
are cached internally for five minutes; live authorization always precedes cache
access. Browser responses are private/no-store, so unpublishing denies subsequent
image requests even with warm server image cache. Both buckets remain private.

## 8. Responsive, accessibility and performance

Desktop/mobile screenshots inspected. Browser assertions found no document
overflow at 360px, 390px or 768px on product views and at 390px on home, catalogue,
brands, contact and about. Mobile filters collapse, navigation supports Escape
and focus restoration, and full-screen images use the native dialog focus trap.
Skip navigation, visible focus, labelled forms/controls, disabled sizes, image
descriptions, live stock announcements and reduced-motion rules are implemented.

Automated axe checks of home, desktop catalogue, mobile product and mobile contact
found zero WCAG 2 A/AA and 2.1 AA violations after correcting muted-text contrast.
This is an automated check of tested states, not a full assistive-technology audit.

Pages/stock render freshly per request; React cache deduplicates only within a
render. SQL performs filtering/counts/pagination, and existing indexes plus the new
price index support reads. Image widths, decoded pixels and source bytes are
bounded. The hero uses optimized local imagery; gallery imagery uses the secure
optimized endpoint. Lightbox imagery is deferred until opened. JavaScript is
limited to navigation, disclosures, image fallback, gallery and variant selection.

## 9. Verification record

| Check | Result |
| --- | --- |
| Unit/database/image regressions | 39 passed, 0 skipped |
| Chromium browser scenarios | 5 passed, including existing admin/customer denial and admin CRUD/images/inventory |
| Automated accessibility | No violations in the four tested WCAG A/AA page states |
| Lint / type checking | Passed |
| Database types | Official types regenerated from remote and checked; 29 public tables, 17 application RPCs |
| Real remote SQL validation | Passed, with all catalogue/banner/hold/order fixtures rolled back |
| Remote schema comparison | Exact match: 32 tables, 255 columns, 172 constraints, 92 indexes, 101 policies, 30 triggers, 25 application functions, 2 private buckets |
| Remote SQL lint | No schema errors |
| Remote advisors | No errors; existing platform-helper and additive SELECT-policy warnings remain unchanged |
| Real Supabase HTTP/Storage | Public contracts and service-only RPC restriction passed; private probe upload/sign/download matched bytes and exact probe path was removed |
| Production build | Passed |
| Production HTTP smoke | Built app connected to the real project: home/shop/brands/about/contact/planned bag passed; missing media/availability and arbitrary-path attempts returned 404 |
| Production browser smoke | Real empty-catalogue desktop and 390px mobile rendered; no horizontal overflow |
| Environment/dependencies | Configured privileged secrets absent from project/browser bundles; local env ignored; `npm audit` found 0 vulnerabilities |

Commands passed: `npm run check`, `npm run test:browser`,
`npm run db:types:foundation -- --check`, `npm run db:types:remote -- <project-ref>`,
`npm run supabase:verify-schema -- <project-ref>`, `npm run env:audit -- --build`,
`npm audit`, remote migration history, SQL lint/advisors, the rolled-back SQL file,
and `npm run storefront:validate -- <project-ref> http://127.0.0.1:3100`.
Post-validation counts confirmed zero validation orders, banners or Storage probes
and zero real products. `.env.local` was unchanged. No Git repository exists in
this checkout, so committed-history auditing is not applicable.

Browser fixtures use actual migrations/in-memory PostgreSQL with isolated local
Auth/Storage endpoints. They never read real secrets or create production products.
The real SQL validation tests publication, filters, images, banner schedules,
holds/releases and genuine paid-order ranking within a rollback. No real Auth
identity was chosen or created. Positive published-product media is browser-fixture
tested; real Storage signing/download is verified separately because the live
catalogue has no products. See [the validation runbook](storefront.md#validation-commands).

## 10. Manual setup and limitations

- Publish genuine products, colours/sizes/stock and images through the existing
  admin. Provision the owner's confirmed Auth identity using the Phase 2A runbook
  if that has not yet been done. The task does not choose an administrator.
- Set canonical HTTPS `APP_URL` for deployment and retain the server-only secret.
  Auth/email/MFA deployment settings remain the owner's Phase 1.5 setup. The
  inherited prelaunch `noindex` metadata remains; review before public launch.
- There is no new homepage/banner editor. Use documented existing database records
  until content-management UI is added. Missing social/hour information is omitted.
- Stock is refreshed periodically, not streamed. Displayed stock is not a hold;
  checkout reservation/payment races remain Phase 2C work.
- Chromium was tested; physical devices, Safari, Firefox, full screen-reader and
  deployment/CDN/load testing were not performed. Automated accessibility does not
  replace a manual audit.
- Next streaming missing-product pages can send HTTP 200 before `notFound()`;
  the missing-page UI/noindex is verified. JSON availability/media endpoints return
  actual 404s for missing/draft/withdrawn records. No draft content is rendered.
- Converted images are cached server-side, but every image request makes a fresh
  authorization read. Already-visible pixels cannot be recalled. Operator-driven
  Storage cleanup from Phase 2A remains unchanged.
- No cart operations, checkout, KOKO, payment, order management, invoice generation
  or tracking was implemented. `/cart` clearly states that shopping is planned.

## 11. Recommended Phase 2C

Build server-authorized customer/guest carts with variant quantity validation,
authoritative prices, owned/hashed guest access and idempotent stock reservations.
Then implement checkout/delivery/customer details and provider-neutral payment
adapters with verified webhooks. Test overlapping independent connections for
shared-stock checkout and retries before enabling purchases. Keep displayed stock
advisory and preserve immutable financial/order snapshots. Complete genuine
catalogue content, owner account setup and deployed browser checks before launch.
