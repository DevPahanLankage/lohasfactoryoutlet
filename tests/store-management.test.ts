import test, { before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "../scripts/database-harness";
import { seedStorefrontTestData } from "../scripts/storefront-test-data";
import {
  promotionInputSchema,
  sectionInputSchema,
  bannerInputSchema,
  businessInputSchema,
  storeDataSchema,
  promotionState,
} from "../src/features/store/contracts";
import { profileInputSchema } from "../src/features/orders/profile";
import { defaultHomeSections } from "../src/features/store/homepage";
import {
  contextSchema,
  catalogueSchema,
} from "../src/features/catalogue/contracts";
let db: PGlite,
  f: Awaited<ReturnType<typeof seedStorefrontTestData>>,
  admin: string,
  customer: string;
before(async () => {
  db = await createTestDatabase();
});
after(async () => db.close());
beforeEach(async () => {
  await db.exec("begin");
  f = await seedStorefrontTestData(db);
  admin = randomUUID();
  customer = randomUUID();
  await db.query("insert into auth.users(id) values($1),($2)", [
    admin,
    customer,
  ]);
  await db.query("insert into private.admin_users(user_id) values($1)", [
    admin,
  ]);
});
afterEach(async () => db.exec("rollback"));
async function rpc(name: string, args: unknown[] = []) {
  await db.exec("savepoint store_call;set local role service_role");
  try {
    const r = await db.query<{ data: unknown }>(
      `select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) as data`,
      args.map((v) =>
        typeof v === "object" && v !== null ? JSON.stringify(v) : v,
      ),
    );
    await db.exec("reset role;release savepoint store_call");
    return r.rows[0]!.data;
  } catch (e) {
    await db.exec(
      "rollback to savepoint store_call;reset role;release savepoint store_call",
    );
    throw e;
  }
}
async function data() {
  return storeDataSchema.parse(await rpc("admin_store_data", [admin]));
}
async function save(kind: string, value: unknown, remove = false) {
  return rpc("admin_store_mutation", [admin, kind, value, remove]);
}
const hash = createHash("sha256")
  .update("store-validation-guest")
  .digest("hex");
function promotion() {
  return promotionInputSchema.parse({
    id: randomUUID(),
    code: `OFFER_${randomUUID().slice(0, 8).toUpperCase()}`,
    name: "A real discount rule",
    description: "A defined saving",
    kind: "percentage",
    fixed_amount: null,
    percentage: "10",
    minimum_subtotal: "1000.00",
    maximum_discount: "500.00",
    max_redemptions: 10,
    starts_at: new Date(Date.now() - 86400000).toISOString(),
    ends_at: new Date(Date.now() + 86400000).toISOString(),
    is_active: true,
    product_ids: [f.product],
  });
}
function section(key = `section-${randomUUID()}`) {
  return sectionInputSchema.parse({
    id: randomUUID(),
    key,
    title: "Our selected pieces",
    kind: "product_collection",
    content: {
      collection: "new-arrivals",
      product_ids: [f.product, f.draft],
      limit: 2,
    },
    sort_order: 0,
    is_active: true,
  });
}
function banner() {
  return bannerInputSchema.parse({
    id: randomUUID(),
    title: "Current campaign",
    description: "Campaign details",
    alt_text: "An editorial display",
    link_path: "/shop",
    starts_at: null,
    ends_at: null,
    sort_order: 0,
    is_active: false,
  });
}

test("promotion create/edit/deactivate shares the authoritative quote engine and public schedule", async () => {
  const p = promotion();
  await save("promotion", p);
  let d = await data();
  assert.equal(d.promotions.length, 1);
  assert.equal(d.promotions[0]!.percentage, "10.00");
  const bag = (await rpc("commerce_mutate_cart", [
    hash,
    "add",
    null,
    null,
    f.variants[0],
    1,
  ])) as { cart: { id: string } };
  const quote = () =>
    rpc("commerce_quote", [
      bag.cart.id,
      { method: "pickup", district: "" },
      null,
      hash,
      p.code,
    ]) as Promise<{ discount_total: string }>;
  assert.equal((await quote()).discount_total, "200.00");
  const current = d.promotions[0]!;
  await save("promotion", { ...current, percentage: "15" });
  assert.equal((await quote()).discount_total, "300.00");
  await assert.rejects(
    save("promotion", { ...current, name: "Stale edit" }),
    /STALE_CONTENT/,
  );
  d = await data();
  await save("promotion", { ...d.promotions[0], is_active: false });
  await assert.rejects(quote(), /INVALID_PROMOTION/);
  assert.equal(
    contextSchema.parse(await rpc("storefront_context")).promotions.length,
    0,
  );
});
test("expired and scheduled promotions never apply or appear publicly; malformed discounts fail validation", async () => {
  const p = promotion();
  assert.equal(
    promotionInputSchema.safeParse({ ...p, percentage: "101" }).success,
    false,
  );
  assert.equal(
    promotionInputSchema.safeParse({
      ...p,
      kind: "fixed",
      fixed_amount: "0.00",
    }).success,
    false,
  );
  assert.equal(
    promotionInputSchema.safeParse({ ...p, ends_at: p.starts_at }).success,
    false,
  );
  await save("promotion", {
    ...p,
    starts_at: new Date(Date.now() + 100000).toISOString(),
    ends_at: new Date(Date.now() + 200000).toISOString(),
  });
  assert.equal(
    contextSchema.parse(await rpc("storefront_context")).promotions.length,
    0,
  );
  assert.equal(promotionState((await data()).promotions[0]!), "scheduled");
  const row = (await data()).promotions[0]!;
  await save("promotion", {
    ...row,
    starts_at: "2020-01-01T00:00:00Z",
    ends_at: "2020-02-01T00:00:00Z",
  });
  assert.equal(promotionState((await data()).promotions[0]!), "expired");
  assert.equal(
    contextSchema.parse(await rpc("storefront_context")).promotions.length,
    0,
  );
});
test("default homepage customization is atomic, retains the current collections and never overwrites configured sections", async () => {
  const sections = defaultHomeSections.map((s, i) =>
    sectionInputSchema.parse({
      ...s,
      id: randomUUID(),
      sort_order: i,
      is_active: true,
    }),
  );
  await assert.rejects(
    rpc("admin_homepage_defaults", [
      admin,
      [sections[0], { ...sections[0], id: randomUUID() }],
    ]),
    /duplicate key/,
  );
  assert.equal((await data()).sections.length, 0);
  await rpc("admin_homepage_defaults", [admin, sections]);
  assert.deepEqual(
    (await data()).sections.map((s) => s.key),
    defaultHomeSections.map((s) => s.key),
  );
  await assert.rejects(
    rpc("admin_homepage_defaults", [admin, sections]),
    /HOMEPAGE_CONFIGURED/,
  );
  await assert.rejects(
    rpc("admin_homepage_defaults", [customer, sections]),
    /ADMIN_REQUIRED/,
  );
});

test("homepage configuration preserves order/visibility and curated catalogue never publishes drafts", async () => {
  const a = section(),
    b = section();
  await save("section", a);
  await save("section", { ...b, title: "Second section" });
  await save("section_order", { ids: [b.id, a.id] });
  let c = contextSchema.parse(await rpc("storefront_context"));
  assert.deepEqual(
    c.sections.map((s) => s.key),
    [b.key, a.key],
  );
  const products = catalogueSchema.parse(
    await rpc("storefront_catalogue", [
      { product_ids: [f.product, f.draft], limit: 2 },
    ]),
  );
  assert.deepEqual(
    products.products.map((v) => v.id),
    [f.product],
  );
  const latest = (await data()).sections.find((s) => s.id === b.id)!;
  await save("section", { ...latest, is_active: false });
  c = contextSchema.parse(await rpc("storefront_context"));
  assert.equal(
    c.sections.some((s) => s.key === b.key),
    false,
  );
  await assert.rejects(
    save("section_order", { ids: [a.id, a.id] }),
    /INVALID_INPUT/,
  );
  await save(
    "section",
    (await data()).sections.find((s) => s.id === a.id),
    true,
  );
  assert.equal((await data()).sections.length, 1);
});
test("banner drafts/schedules/links remain private and image replacement reuses durable safe cleanup", async () => {
  const b = banner();
  await save("banner", b);
  await assert.rejects(
    save("banner", {
      ...(await data()).banners.find((v) => v.id === b.id),
      is_active: true,
    }),
    /BANNER_IMAGE_REQUIRED/,
  );
  const first = `${b.id}/${randomUUID()}.webp`;
  await rpc("admin_banner_asset", [admin, b.id, first, false]);
  await rpc("admin_banner_asset", [admin, b.id, first, true]);
  const updated = (await data()).banners.find((v) => v.id === b.id)!;
  await save("banner", { ...updated, is_active: true });
  assert.ok(
    contextSchema
      .parse(await rpc("storefront_context"))
      .banners.some((v) => v.id === b.id),
  );
  const bytes = JSON.stringify(await rpc("admin_store_data", [admin]));
  assert.equal(bytes.includes(first), false);
  assert.equal(
    JSON.stringify(await rpc("storefront_context")).includes(first),
    false,
  );
  // Even an accidentally queued live banner must not be deleted by product cleanup.
  await db.query(
    "insert into private.storage_cleanup_jobs(storage_path) values($1)",
    [first],
  );
  assert.equal(
    JSON.stringify(await rpc("admin_cleanup_jobs", [admin])).includes(first),
    false,
  );
  const second = `${b.id}/${randomUUID()}.webp`;
  await rpc("admin_banner_asset", [admin, b.id, second, false]);
  await rpc("admin_banner_asset", [admin, b.id, second, true]);
  assert.ok(
    JSON.stringify(await rpc("admin_cleanup_jobs", [admin])).includes(first),
  );
  let latest = (await data()).banners.find((v) => v.id === b.id)!;
  await save("banner", {
    ...latest,
    starts_at: "2035-01-01T00:00:00Z",
    ends_at: "2035-02-01T00:00:00Z",
  });
  assert.equal(await rpc("storefront_image", [b.id, "banner"]), null);
  latest = (await data()).banners.find((v) => v.id === b.id)!;
  await save("banner", latest, true);
  assert.equal(
    (await data()).banners.some((v) => v.id === b.id),
    false,
  );
  assert.ok(
    JSON.stringify(await rpc("admin_cleanup_jobs", [admin])).includes(second),
  );
  assert.equal(
    bannerInputSchema.safeParse({ ...b, link_path: "//evil.invalid" }).success,
    false,
  );
  assert.equal(
    bannerInputSchema.safeParse({ ...b, link_path: "/\\evil" }).success,
    false,
  );
  await assert.rejects(
    rpc("admin_banner_asset", [admin, randomUUID(), first, true]),
    /NOT_FOUND/,
  );
});
test("business settings publish plain content/optional hours and keep historical order snapshots immutable", async () => {
  const before = (await data()).settings;
  const order = randomUUID();
  await db.query(
    "insert into public.orders(id,checkout_key,email,customer_name,phone,shipping_address,delivery_zone_name,subtotal,delivery_fee,grand_total,seller_snapshot) values($1,$2,'validation@example.invalid','Snapshot customer','0701581227',jsonb_build_object('method','pickup'),'Pickup',100,0,100,$3)",
    [
      order,
      randomUUID(),
      JSON.stringify({ business_name: before.business_name }),
    ],
  );
  const input = businessInputSchema.parse({
    ...before,
    business_name: "Updated business title",
    email: null,
    about_body: "Business-supplied content",
    opening_hours: {
      monday: { state: "open", opens: "09:00", closes: "17:00" },
    },
    instagram_url: "https://www.instagram.com/lohas/",
  });
  await save("settings", input);
  const c = contextSchema.parse(await rpc("storefront_context"));
  assert.equal(c.settings.business_name, input.business_name);
  assert.equal(c.settings.opening_hours.monday?.opens, "09:00");
  assert.equal(c.settings.opening_hours.tuesday, undefined);
  assert.equal(c.settings.email, null);
  assert.equal(
    (
      await db.query<{ seller_snapshot: { business_name: string } }>(
        "select seller_snapshot from public.orders where id=$1",
        [order],
      )
    ).rows[0]!.seller_snapshot.business_name,
    before.business_name,
  );
  await assert.rejects(save("settings", input), /STALE_CONTENT/);
  assert.equal(
    businessInputSchema.safeParse({
      ...input,
      instagram_url: "javascript:alert(1)",
    }).success,
    false,
  );
  assert.equal(
    businessInputSchema.safeParse({
      ...input,
      opening_hours: {
        monday: { state: "open", opens: "18:00", closes: "09:00" },
      },
    }).success,
    false,
  );
});
test("new management RPCs reject browser execution and repeat actual administrator membership checks", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`savepoint role_test;set role ${role}`);
    await assert.rejects(
      db.query("select public.admin_store_data($1)", [admin]),
      /permission denied/,
    );
    await db.exec(
      "rollback to savepoint role_test;reset role;release savepoint role_test",
    );
  }
  await assert.rejects(rpc("admin_store_data", [customer]), /ADMIN_REQUIRED/);
  await assert.rejects(
    rpc("admin_store_mutation", [customer, "promotion", promotion(), false]),
    /ADMIN_REQUIRED/,
  );
  await db.query("delete from private.admin_users where user_id=$1", [admin]);
  await assert.rejects(rpc("admin_store_data", [admin]), /ADMIN_REQUIRED/);
});
test("customer profile ownership is enforced by existing RLS and identity is never accepted from the form", async () => {
  assert.equal(
    profileInputSchema.safeParse({
      full_name: "Alex",
      phone: "0701581227",
      user_id: admin,
    }).success,
    false,
  );
  await db.query(
    "insert into public.customer_profiles(user_id,full_name) values($1,'Customer'),($2,'Private admin')",
    [customer, admin],
  );
  await db.exec("set local role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
    customer,
  ]);
  const rows = await db.query<{ user_id: string }>(
    "select user_id from public.customer_profiles",
  );
  assert.deepEqual(rows.rows, [{ user_id: customer }]);
  await db.query(
    "update public.customer_profiles set full_name='Updated customer' where user_id=$1",
    [customer],
  );
  const cross = await db.query(
    "update public.customer_profiles set full_name='Spoofed' where user_id=$1 returning user_id",
    [admin],
  );
  assert.equal(cross.rows.length, 0);
  await db.exec("reset role");
});

test("browser roles can read eligible banner metadata but cannot select private object paths", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`savepoint path_check;set role ${role}`);
    const metadata = await db.query("select id,title from public.banners");
    assert.ok(metadata.rows.length > 0);
    await assert.rejects(
      db.query("select storage_path from public.banners"),
      /permission denied/,
    );
    await db.exec(
      "rollback to savepoint path_check;reset role;release savepoint path_check",
    );
  }
});

test("current remote validation script is transaction-only and includes management mutations", async () => {
  const sql = await readFile("supabase/validate-store-management.sql", "utf8");
  await db.exec(sql);
  assert.equal(
    (
      await db.query<{ count: number }>(
        "select count(*)::int from public.promotions where code like 'VALIDATE2D_%'",
      )
    ).rows[0]!.count,
    0,
  );
});
