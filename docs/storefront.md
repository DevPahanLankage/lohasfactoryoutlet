# Public storefront operations

The public site uses the existing catalogue, categories, brands, variants, images,
inventory, reservations, homepage sections, banners and store settings. Phase 2C
adds bags, private orders and a gated checkout; [commerce operations](commerce.md)
describes them. Phase 2D adds [store management](store-management.md), current
offers, editable business copy, profiles and owned account history. Real payments
remain disabled.

## Catalogue and routes

`/` is the editorial homepage; `/shop` is the catalogue; `/search` accepts the
header search. `/categories/<slug>` includes active descendant categories.
`/brands` lists active database brands, and `/brands/<slug>` filters the catalogue.
`/products/<slug>` shows published product details. `/about`, `/contact` and the
`/offers`, `/cart`, `/checkout`, `/account` and `/orders/access` complete the current
customer navigation.

Manage genuine products through the existing `/admin` workspace. Draft/archived
products never enter the server projection, including for signed-in administrators.
Categories/brands must be active to appear. Only active variants supply size and
colour facets. A product without usable images displays a neutral fallback.

Catalogue filters use shareable GET URLs: `search`, `category`, `brand`, `size`,
`colour`, `min`, `max`, `availability`, `collection`, `sort`, `page`. Sort choices
are `newest`, `price-asc`, `price-desc`, `name`, `featured`. Pages contain 24 records;
size and colour filters must match the same variant. In-stock filters also require
that combination to have positive sellable quantity. Prices use the exact decimal
representation and the existing bigint discount calculation.

The server projection deliberately excludes SKUs, raw inventory, hold quantities,
customer/order data, revision fields and Storage paths. The displayed quantity is
sellable stock: on-hand minus unexpired active reservations, clamped to zero.
Product selections refresh at load, on colour/size changes, every 30 seconds and
when returning to the tab. Failed refreshes disable enquiries until recovery.
Colour changes clear the size, reset the gallery and show only applicable sizes.
Unavailable sizes are disabled and crossed out. Exactly one available item shows
the required red “Only 1 available!” message.

Availability is an observation, not a stock reservation. Future checkout must
read authoritative prices and lock/reserve inventory on the server. Legacy
variant price overrides are displayed when that variant is selected.

## Homepage configuration

The original `homepage_sections` table controls ordered, active sections. There
is no new homepage editor in this phase; use trusted Supabase Dashboard table/SQL
tools until later admin content management is added. `is_active` is the existing
publication flag. Inactive sections never render. If the table has any records,
only its active records render; disabling every record disables managed sections.

When no sections have been configured, the fallback definitions are headings and
queries, never seeded products:

| Section key / `content.collection` | Database selection |
| --- | --- |
| `new-arrivals` | Latest published records |
| `featured-products` | Published `is_featured` products |
| `exclusive-deals` | Published products with a lower sale price |
| `limited-stock` | Positive sellable quantity at/below the configurable Inventory threshold |
| `best-sellers` | Genuine quantities in paid, non-cancelled order snapshots |
| `featured-brands` | Active brands from the existing brand catalogue |

Collections show up to four products. Empty collections are hidden, with an honest
new-arrivals empty state linking to the physical store. Best sellers remain hidden
until genuine qualifying order data exists; no sales claims or metrics are seeded.
Until a brand feature flag/editor exists, Featured Brands falls back to active
brands, up to ten, with a link to the full directory.

Set `kind='product_collection'` with `content={"collection":"featured-products"}`,
or a corresponding key above. A category section uses `kind='category'` and
`content={"category":"ACTIVE_CATEGORY_SLUG"}`. A text section uses `kind='text'`
and `content={"body":"Manually entered plain text."}`. Titles remain database
content. Text is escaped, never rendered as HTML. Unsupported content is ignored.
At most twelve sections render per homepage request.

The existing `banners` table supplies image, title, alt text and optional internal
link. A banner displays only if active and inside its start/end window. Its asset
must exist in the private `catalogue` bucket. The endpoint repeats the schedule
check on image requests. External/protocol-relative/control-character links are
rejected. Promotion-code checkout discounts remain outside this phase; deals here
are actual catalogue sale prices, never assumed promotion eligibility.

## Business details and editorial assets

Business name, address, phone and optional email come from `store_settings`.
The same configured business phone supplies WhatsApp enquiries (Sri Lankan local
numbers are normalized to international format). No opening hours, Instagram,
Facebook, reviews or authenticity statements were invented. Missing social links
and email are omitted. Contact links use explicit external links without embedded
third-party trackers/maps. WhatsApp opens a prepared message; the customer sends it.

The text wordmark is a provisional typographic treatment, not an approved custom
symbol. Replace it with the owner's approved asset when supplied. The self-hosted
editorial photograph is RDNE Stock project on
[Pexels](https://www.pexels.com/photo/hanging-clothes-on-a-clothinig-rack-8581033/),
used under the [Pexels licence](https://www.pexels.com/license/). It is labelled
editorial inspiration and is not presented as LOHAS premises or catalogue stock.
Actual product cards use only database image records. No remote image host needs
to be allowlisted, and no Google Font request is required.

## Private media and caching

`/media/product/<image-uuid>?w=640` and `/media/banner/<banner-uuid>?w=960`
accept record identifiers only. Widths are restricted to 320, 640, 960 and 1440.
Unknown query parameters, malformed UUIDs and supplied paths/buckets are rejected.
The service-only `storefront_image` SQL projection checks product publication,
colour ownership or active banner scheduling. Missing/draft/withdrawn images fail.

After this live authorization check, the existing server-only privileged client
creates a 120-second Storage URL. It is fetched only on the server and never sent
to the browser. Sharp bounds source bytes/pixels, strips metadata and emits a
width-limited WebP. Converted bytes are cached internally for five minutes by
project URL, immutable Storage path and bounded width. Authorization is never
cached. Responses use `private, no-store`, so an application image request after
unpublishing is denied even when converted bytes are already cached. Existing
visible browser pixels cannot be recalled; this does not grant future access.

Both Supabase buckets remain private. No RLS policy, public Storage grant or
authenticated membership grant was changed. Three SECURITY INVOKER read RPCs are
executable only by `service_role`; fixed SQL predicates and output contracts define
their public read authorization. The application reuses the existing privileged
factory and catalogue query module. No caller can choose a raw Storage path.

Storefront pages render per request. React cache only deduplicates within that
render. Product/stock/publication data is not cached across requests. Static
editorial imagery uses Next image optimization; public catalogue images use the
bounded media endpoint directly to preserve publication checks.

## Validation commands

```powershell
npm run db:types:foundation -- --check
npm run check
npm run test:browser
npm run env:audit -- --build
npm run supabase:verify-schema -- jaeyyqkkddzunxxtxwkb
npm run storefront:validate -- jaeyyqkkddzunxxtxwkb
npm run db -- db query --remote=jaeyyqkkddzunxxtxwkb --file supabase/validate-storefront.sql --yes --output-format json
```

The SQL validator wraps every catalogue/banner/hold/order fixture in a rollback.
The HTTP validator creates only a uniquely named Storage probe and removes that
exact path in `finally`. It never creates an Auth identity or production product.
For production HTTP smoke checks, start the built app on loopback port 3100 and
append `http://127.0.0.1:3100` to `storefront:validate`. No credentials are accepted
as arguments or printed. Browser tests use local Auth/Storage endpoints and actual
migrated in-memory PostgreSQL, with no `.env.local` access or remote products.

See [the Phase 2B report](phase-2b-report.md) for the actual verification record,
remaining content setup and Phase 2C recommendation.
