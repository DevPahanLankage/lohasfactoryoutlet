# Administrator and catalogue operations

## Create the initial administrator

Promotion, homepage, banner and business-content controls are documented in
[store management](store-management.md). Catalogue/inventory operations below are
retained. No administrator identity is created automatically.

Administrator identity belongs to Supabase Auth. There is no administrator signup
page, metadata switch, public role-management endpoint or password stored in this
repository. If an administrator has not already been provisioned, the owner must
explicitly choose the real identity.

1. In the project's Supabase Dashboard, open **Authentication → Users** and create
   the intended user through Auth. Set a strong password through the trusted Auth
   UI and ensure its email is confirmed. Do not paste credentials into chat/source.
2. Copy that user's Auth UUID, not its email or an API key.
3. In this linked checkout, run the trusted bootstrap with the explicit UUID:

   ```powershell
   npm run admin:grant -- jaeyyqkkddzunxxtxwkb "REPLACE_WITH_CONFIRMED_AUTH_USER_UUID"
   ```

   The script validates UUID/project link, requires a confirmed Auth user, serializes
   initial provisioning, refuses a different existing administrator, and inserts
   membership using authenticated Supabase CLI/database-owner access. It is
   idempotent for the same user. It accepts no password and does not create an Auth
   identity or use the application secret to grant membership.
4. Run `npm run dev` and open <http://localhost:3000/login>. A real administrator
   signs into `/admin`; ordinary customers continue to `/account`. Sign out is
   available at the bottom of the admin sidebar.

The SQL editor remains an alternative: inspect the confirmed Auth UUID and insert
it into `private.admin_users` as the database owner, following
`supabase/bootstrap-admin.sql`. Revoke membership by deleting that exact membership
row through trusted SQL. Subsequent pages/actions/RPCs recheck membership. Do not
grant membership through browser code, editable metadata or a service-role RPC.

## Optional starting categories and brands

Categories, brands and size options in the interface always come from Supabase.
Nothing is automatically seeded when deploying, loading a page or signing up.
After provisioning the administrator, the owner may explicitly run:

```powershell
npm run catalogue:starter-taxonomy -- jaeyyqkkddzunxxtxwkb "REPLACE_WITH_ADMIN_AUTH_USER_UUID"
```

This adds only missing slugs from the brief: Clothing with T-shirts, Shirts, Polos,
Hoodies, Jackets, Trousers and Shorts; Accessories with Wallets, Belts, Caps, Socks
and Bags; and the seven supplied brand examples. It preserves existing rows and
creates no products, stock or footwear categories. Run it only if those examples
are appropriate for the actual store. Otherwise create the desired records in the
Categories/Brands screens. Sizes are managed separately under Inventory → Manage
sizes; create a named one-size option for accessories when appropriate.

## Product workflow

1. Create categories, brands and sizes as required. Categories support parent-child
   relationships; cycles are rejected. Referenced categories/brands/sizes cannot
   be deleted. Categories and brands can be deactivated instead.
2. Choose Products → Add product. Enter the name, unique slug, manual description,
   positive regular LKR price, optional lower positive sale price, brand/categories
   and featured flag. Sale percentages use exact bigint arithmetic, rounded to
   two decimal places. Money is sent/stored as decimal text/numeric, never floats.
3. Add named colours and optional swatches, then choose size records. Every
   colour-size combination receives a unique editable SKU and independent stock
   field. Zero stock is valid. There is one inventory system: the original
   `inventory` row for each original `product_variants` row.
4. Preview the entered text, prices and variant summary before saving. Preview is
   local and explicitly unsaved. Save a new draft first; then add images.
5. Upload the gallery. Set general or colour-specific associations, descriptive
   alt text, main image and order. The first image becomes main automatically.
6. Publish when there is at least one active variant and one image. Unpublish by
   selecting Draft and saving. Products can also be archived.

Product metadata uses an optimistic revision. Stock updates use the previously
displayed quantity (product editor) or inventory timestamp (dedicated inventory
screen), under ordered inventory row locks. If another operation consumes or
adjusts stock, stale edits are rejected rather than restoring old quantities.
Reload/review the latest values before retrying. No-op product saves do not change
inventory timestamps. Future checkout must continue using authoritative SQL prices.

Removing a colour/size combination is allowed only when its inventory is zero and
there are no cart, reservation or order references. First adjust unused stock to
zero, save that change, then remove the variant. A referenced variant must remain;
it can be made inactive when no live reservation would be broken. Historical SKU
changes and variant re-keying are rejected. Colour/size names in old orders remain
the original immutable order-item snapshots.

## Safe product removal

Delete product safely physically removes an unused, zero-stock graph and queues
its image files for removal. If any variant has stock or a cart/reservation/order
reference, the operation archives the product instead. It retains the variant,
inventory, gallery and historical references. This distinction is shown in the UI.

The earlier inventory trigger's blanket delete prohibition was narrowed only for
unused zero-stock rows. Inventory with any historical/cart/hold reference is still
protected, as are reductions below active holds. No inventory mutation grant was
added for anonymous or authenticated roles, and no historical trigger was disabled.

## Image security and cleanup

Uploads go through the authenticated `/admin/api/images` server route. It verifies
the real user and membership, checks the canonical request Origin, bounds the
multipart body, verifies extension/MIME/size, decodes through Sharp with a pixel
limit, rejects unsupported/animated data, removes metadata and re-encodes to WebP
at a maximum 2400×2400 bounding box. Accepted input formats are JPEG, PNG, WebP and
AVIF, up to 8 MiB each. Safe paths use product UUID/random UUID, never supplied names.

The main upload control supports multiple sequential uploads, local previews,
network progress, processing state, errors and a two-minute browser timeout.
Progress measures browser-to-app transfer; Storage processing finishes afterward.
Existing images support replacement, alt/colour editing, main selection, ordering
and deletion. A published product's final image cannot be removed until unpublished.

Both existing Storage buckets remain private. Admin gallery previews are signed
for ten minutes and are renewed when the page reloads. There are no public product
image endpoints or browser service keys. Decode/signing failures have recoverable
UI messages. Upload URLs require the configured `APP_URL` origin; use the canonical
localhost URL in development and HTTPS for deployment. HTTP is accepted only for
loopback hosts when testing a production build locally.

Storage and PostgreSQL do not share a transaction. A private outbox handles that
boundary: upload intents are registered before object writes, successful image
commits clear those intents, and replacement/deletion queues the former paths in
the same transaction as the record change. Interrupted uploads wait 15 minutes
before cleanup; normal obsolete images are eligible immediately. Referenced paths
are excluded. Cleanup runs after image/product mutations in batches of 20, and
Overview offers **Retry file cleanup** when jobs remain. Deletion failures retain
jobs. There is no automatic scheduler; an operator must retry remaining jobs.

## Inventory

Search by product name or SKU, filter by brand and available/low/out-of-stock state,
and page through 50 variants at a time. The table displays product/brand, colour,
size, on-hand, reserved and available quantities. Available means on-hand minus
unexpired active holds. Stock adjustments never decrement reserved units directly.

The configurable low-stock threshold defaults to 5 and is stored in the existing
singleton store settings row. Zero is out of stock; positive available stock at or
below the threshold is low; larger quantities are available. Change the threshold
in Inventory. All writes recheck admin membership server-side and in the SQL RPC.

## Authorization and implementation boundaries

Admin pages use the existing verified Auth/session guards; every data service,
action and upload endpoint repeats authorization. Read queries and mutations use
service-only, SECURITY INVOKER RPCs after deriving the actor UUID from the verified
session. Each RPC checks the live private membership table again. No client can
execute those RPCs, even by supplying an administrator UUID. The service role gained
SELECT on membership solely for that check, not INSERT/UPDATE/DELETE.

The app's privileged client factory is reused only inside `server-only` services.
Catalogues continue using the existing tables/RLS; the only new table is a private,
RLS-enabled file-cleanup outbox. No service key, SQL text or internal database error
is sent to UI components. All form inputs are server-validated; previews are never
authorization or authoritative checkout prices.

Orders, Promotions and Store settings contain clearly labelled later-phase
placeholders. The public holding page remains a holding page. No storefront,
customer registration, cart, checkout, gateway or AI-description feature was added.

## Verification commands

```powershell
npm run db:types:foundation -- --check
npm run check
npx playwright install chromium
npm run test:browser
npm run supabase:verify-schema -- jaeyyqkkddzunxxtxwkb
npm run supabase:validate -- jaeyyqkkddzunxxtxwkb --catalogue
npm run env:audit -- --build
```

Run browser tests before a production build, or rebuild afterward: Playwright uses
an isolated local Next development server and in-memory PostgreSQL/Auth/Storage
fixture; it never reads credentials or calls the live project. The remote validator
creates temporary customer Auth identities, gives one transaction-local membership
for SQL assertions only, and rolls back every catalogue/membership fixture. It
cleans up its temporary users/objects. It does not provision the real administrator.
Do not rebuild while a browser/HTTP validation server is using the same checkout.
