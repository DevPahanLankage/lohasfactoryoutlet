import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "../scripts/database-harness";
import { seedStorefrontTestData } from "../scripts/storefront-test-data";
import {
  catalogueSchema,
  contextSchema,
  filterSchema,
} from "../src/features/catalogue/contracts";
import {
  availableVariant,
  galleryForColour,
  enquiryUrl,
  safeLocalPath,
  whatsappNumber,
} from "../src/features/catalogue/model";
let db: PGlite, fixture: Awaited<ReturnType<typeof seedStorefrontTestData>>;
before(async () => {
  db = await createTestDatabase();
  fixture = await seedStorefrontTestData(db);
  await db.query(
    "insert into storage.objects(bucket_id,name) values('catalogue',$1),('invoices','private-invoice.pdf')",
    [`${fixture.product}/${fixture.images[0]!.id}.webp`],
  );
});
after(async () => {
  await db.close();
});
async function catalogue(query: Record<string, unknown> = {}) {
  return catalogueSchema.parse(
    (
      await db.query<{ data: unknown }>(
        "select public.storefront_catalogue($1) as data",
        [JSON.stringify(query)],
      )
    ).rows[0]!.data,
  );
}
test("storefront projection excludes drafts and never exposes internal inventory, SKU or storage paths", async () => {
  const data = await catalogue();
  assert.equal(data.total, 2);
  assert.equal((await catalogue({ slug: "secret-draft-jacket" })).total, 0);
  const raw = JSON.stringify(data);
  for (const name of [
    "stock_on_hand",
    "held",
    "reserved",
    "sku",
    "storage_path",
    "revision",
    "Private description",
  ])
    assert.equal(raw.includes(name), false, name);
  assert.equal(
    data.products.find((p) => p.id === fixture.product)!.available,
    6,
  );
});
test("category descendants, brands, search and price/variant filters run in PostgreSQL", async () => {
  assert.equal(
    (await catalogue({ category: "clothing" })).products[0]?.id,
    fixture.product,
  );
  assert.equal(
    (await catalogue({ category: "accessories" })).products[0]?.id,
    fixture.wallet,
  );
  assert.equal((await catalogue({ brand: "fixture-label" })).total, 2);
  assert.equal((await catalogue({ search: "COTTON" })).total, 1);
  assert.equal(
    (await catalogue({ min: "2001", max: "5000" })).products[0]?.id,
    fixture.wallet,
  );
  assert.equal((await catalogue({ size: "L", colour: "Black" })).total, 0);
  assert.equal(
    (await catalogue({ size: "M", colour: "Black", availability: "in-stock" }))
      .total,
    0,
  );
  assert.equal(
    (await catalogue({ size: "M", colour: "White", availability: "in-stock" }))
      .total,
    1,
  );
  assert.equal(
    (await catalogue({ sort: "price-asc", limit: 1 })).products[0]?.id,
    fixture.product,
  );
  assert.equal(
    (await catalogue({ sort: "price-desc", limit: 1, page: 2 })).products[0]
      ?.id,
    fixture.product,
  );
  assert.equal((await catalogue({ search: "%" })).total, 0);
});
test("homepage collections use real sale/feature/stock values and have no fabricated best sellers", async () => {
  for (const collection of ["featured-products", "exclusive-deals"])
    assert.equal(
      (await catalogue({ collection })).products[0]?.id,
      fixture.product,
    );
  assert.equal((await catalogue({ collection: "best-sellers" })).total, 0);
  assert.equal((await catalogue({ collection: "limited-stock" })).total, 0);
  await db.exec("update public.store_settings set low_stock_threshold=10");
  assert.equal((await catalogue({ collection: "limited-stock" })).total, 1);
  await db.exec("update public.store_settings set low_stock_threshold=5");
});
test("public context returns only active taxonomy, published variant facets and current banners", async () => {
  const data = contextSchema.parse(
    (
      await db.query<{ data: unknown }>(
        "select public.storefront_context() as data",
      )
    ).rows[0]!.data,
  );
  assert.deepEqual(data.colours, ["Black", "White"]);
  assert.deepEqual(data.sizes, ["S", "M", "L"]);
  assert.deepEqual(
    data.banners.map((b) => b.id),
    [fixture.activeBanner],
  );
  assert.equal(data.sections_configured, false);
  assert.equal("low_stock_threshold" in data.settings, false);
});
test("availability subtracts active holds and ignores expired/released reservations", async () => {
  const user = randomUUID(),
    cart = randomUUID(),
    reservation = randomUUID();
  await db.query("insert into auth.users(id) values($1)", [user]);
  await db.query("insert into public.carts(id,user_id) values($1,$2)", [
    cart,
    user,
  ]);
  await db.query(
    "insert into public.stock_reservations(id,cart_id,idempotency_key,expires_at) values($1,$2,$3,now()+interval '5 minutes')",
    [reservation, cart, randomUUID()],
  );
  await db.query(
    "insert into public.stock_reservation_items(reservation_id,variant_id,quantity) values($1,$2,1)",
    [reservation, fixture.variants[0]!],
  );
  const p = (await catalogue({ slug: "everyday-cotton-polo" })).products[0]!;
  assert.equal(
    p.variants.find((v) => v.id === fixture.variants[0])!.available,
    0,
  );
  assert.equal(p.available, 5);
  await db.query(
    "update public.stock_reservations set status='released' where id=$1",
    [reservation],
  );
  assert.equal((await catalogue({ slug: p.slug })).products[0]!.available, 6);
});
test("gallery and selection state isolate colours, cross out zero stock and preserve exact money", async () => {
  const p = (await catalogue({ slug: "everyday-cotton-polo" })).products[0]!;
  assert.deepEqual(
    galleryForColour(p.images, fixture.black).map((i) => i.alt_text),
    ["Black polo front", "Polo fabric detail"],
  );
  assert.deepEqual(
    galleryForColour(p.images, fixture.white).map((i) => i.alt_text),
    ["White polo front", "Polo fabric detail"],
  );
  assert.equal(availableVariant(p, fixture.black, fixture.m), null);
  assert.equal(availableVariant(p, fixture.black, fixture.s)!.available, 1);
  assert.equal(availableVariant(p, fixture.white, fixture.s), null);
  assert.equal(p.discounted_price, "2000.00");
});
test("media authorization requires an active owner or a current active banner and rejects wrong kinds", async () => {
  const image = async (id: string, kind = "product") =>
    (
      await db.query<{ data: unknown }>(
        "select public.storefront_image($1,$2) as data",
        [id, kind],
      )
    ).rows[0]!.data;
  assert.ok(await image(fixture.images[0]!.id));
  assert.equal(await image(fixture.images[3]!.id), null);
  assert.equal((await image(fixture.activeBanner, "banner")) !== null, true);
  for (const id of [fixture.expiredBanner, fixture.futureBanner])
    assert.equal(await image(id, "banner"), null);
  assert.equal(await image(fixture.images[0]!.id, "invoices"), null);
  await db.query("update public.products set status='draft' where id=$1", [
    fixture.product,
  ]);
  assert.equal(await image(fixture.images[0]!.id), null);
  await db.query("update public.products set status='active' where id=$1", [
    fixture.product,
  ]);
});
test("anonymous/customer roles cannot call service projections, inspect raw stock or sign private objects", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    try {
      for (const query of [
        "select public.storefront_catalogue()",
        "select public.storefront_context()",
        `select public.storefront_image('${fixture.images[0]!.id}')`,
      ])
        await assert.rejects(db.query(query), /permission denied/);
      if (role === "anon")
        await assert.rejects(
          db.query("select stock_on_hand from public.inventory"),
          /permission denied/,
        );
      else
        assert.deepEqual(
          (await db.query("select stock_on_hand from public.inventory")).rows,
          [],
        );
      assert.equal(
        (await db.query("select * from storage.objects")).rows.length,
        0,
      );
    } finally {
      await db.exec("reset role");
    }
  }
});
test("WhatsApp enquiries encode all selected fields and never send messages automatically", () => {
  const url = enquiryUrl({
    phone: "070 158 1227",
    name: "Cotton & linen",
    colour: "Black",
    size: "M",
    price: "LKR 2,000.00",
    url: "https://lohas.example/products/cotton",
  })!;
  const parsed = new URL(url);
  assert.equal(parsed.pathname, "/94701581227");
  assert.equal(
    parsed.searchParams.get("text"),
    "Hi! I'd like to enquire about Cotton & linen. Colour: Black. Size: M. Price: LKR 2,000.00. Product: https://lohas.example/products/cotton",
  );
  assert.equal(whatsappNumber("not configured"), null);
});
test("catalogue validation bounds requests and banner destinations reject external/path attacks", () => {
  for (const input of [
    { page: 0 },
    { page: 10001 },
    { min: "-1" },
    { min: "200", max: "100" },
    { limit: 500 },
    { sort: "inject" },
  ])
    assert.equal(filterSchema.safeParse(input).success, false);
  for (const path of [
    "//evil.test",
    "/\\evil.test",
    "javascript:alert(1)",
    "/\n/evil",
  ])
    assert.equal(safeLocalPath(path), null);
  assert.equal(
    safeLocalPath("/shop?collection=exclusive-deals"),
    "/shop?collection=exclusive-deals",
  );
});

test("live-validation SQL covers publication, image withdrawal, holds, banners and actual paid-order ranking in a rollback", async () => {
  await db.exec(await readFile("supabase/validate-storefront.sql", "utf8"));
});
