import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "../scripts/database-harness";
import {
  productInputSchema,
  discountPercentage,
  normalizePrice,
  type ProductInput,
} from "../src/features/admin/schemas";

let db: PGlite;
const admin = randomUUID(),
  customer = randomUUID();
before(async () => {
  db = await createTestDatabase();
  await db.query("insert into auth.users(id) values($1),($2)", [admin, customer]);
  await db.query("insert into private.admin_users(user_id) values($1)", [admin]);
});
after(async () => {
  await db.close();
});
async function service<T>(fn: () => Promise<T>) {
  await db.exec("set role service_role");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
async function taxonomy(
  kind: string,
  name = `Test ${randomUUID()}`,
  extra: Record<string, unknown> = {},
) {
  const payload = {
    id: null,
    name,
    slug: `test-${randomUUID()}`,
    parent_id: null,
    is_active: true,
    sort_order: 0,
    ...extra,
  };
  return (
    await service(() =>
      db.query<{ id: string }>("select public.admin_manage_taxonomy($1,$2,$3) as id", [
        admin,
        kind,
        JSON.stringify(payload),
      ]),
    )
  ).rows[0]!.id;
}
async function fixture(stock = 0) {
  const size = await taxonomy("sizes"),
    colour = randomUUID(),
    variant = randomUUID();
  const input: ProductInput = {
    id: null,
    revision: null,
    name: "Test product",
    slug: `test-${randomUUID()}`,
    description: "Manually entered",
    brand_id: null,
    base_price: "1000.00",
    discounted_price: "800.00",
    is_featured: true,
    status: "draft",
    category_ids: [],
    colours: [{ id: colour, name: "Black", hex_code: "#000000", sort_order: 0 }],
    variants: [
      {
        id: variant,
        colour_id: colour,
        size_id: size,
        sku: `TEST-${randomUUID()}`,
        stock_on_hand: stock,
        expected_stock: null,
        is_active: true,
      },
    ],
  };
  const id = await save(input);
  return {
    input: {
      ...input,
      id,
      revision: 1,
      variants: input.variants.map((v) => ({ ...v, expected_stock: stock })),
    },
    id,
    size,
    colour,
    variant,
  };
}
async function save(input: ProductInput, actor = admin) {
  return (
    await service(() =>
      db.query<{ id: string }>("select public.admin_save_product($1,$2) as id", [
        actor,
        JSON.stringify(input),
      ]),
    )
  ).rows[0]!.id;
}
async function image(
  product: string,
  path = `${product}/${randomUUID()}.webp`,
  id = "",
  extra: Record<string, unknown> = {},
) {
  return (
    await service(() =>
      db.query<{ id: string }>("select public.admin_image_mutation($1,$2,$3,$4) as id", [
        admin,
        product,
        id,
        JSON.stringify({
          storage_path: path,
          colour_id: null,
          alt_text: "Test image",
          sort_order: 0,
          is_main: false,
          ...extra,
        }),
      ]),
    )
  ).rows[0]!.id;
}

test("catalogue operations require a service caller and real admin membership", async () => {
  const f = await fixture();
  await assert.rejects(save(f.input, customer), /ADMIN_REQUIRED/);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    try {
      await assert.rejects(
        db.query("select public.admin_save_product($1,$2)", [admin, JSON.stringify(f.input)]),
        /permission denied/,
      );
    } finally {
      await db.exec("reset role");
    }
  }
  await db.query("delete from private.admin_users where user_id=$1", [admin]);
  await assert.rejects(
    service(() => db.query("select public.admin_catalogue_data($1)", [admin])),
    /ADMIN_REQUIRED/,
  );
  await db.query("insert into private.admin_users(user_id) values($1)", [admin]);
});

test("product graph saves exact prices, taxonomy and featured state; edits detect stale revision", async () => {
  const f = await fixture(),
    category = await taxonomy("categories"),
    brand = await taxonomy("brands");
  await save({ ...f.input, name: "Edited", category_ids: [category], brand_id: brand });
  const result = await db.query<{
    price: string;
    sale: string;
    revision: number;
    is_featured: boolean;
  }>(
    "select base_price::text as price,discounted_price::text as sale,revision,is_featured from public.products where id=$1",
    [f.id],
  );
  assert.deepEqual(result.rows[0], {
    price: "1000.00",
    sale: "800.00",
    revision: 2,
    is_featured: true,
  });
  assert.equal(
    (
      await db.query(
        "select 1 from public.product_categories where product_id=$1 and category_id=$2",
        [f.id, category],
      )
    ).rows.length,
    1,
  );
  await assert.rejects(save(f.input), /STALE_PRODUCT/);
  await assert.rejects(
    save({ ...f.input, revision: 2, discounted_price: "1500.00" }),
    /products_sale_price_check/,
  );
  await assert.rejects(
    db.query("update public.products set base_price=0,discounted_price=null where id=$1", [f.id]),
    /products_regular_price_positive/,
  );
});

test("publish requires an image and active variant, then supports unpublishing", async () => {
  const f = await fixture();
  await assert.rejects(save({ ...f.input, status: "active" }), /PUBLISH_INCOMPLETE/);
  await image(f.id);
  await save({ ...f.input, status: "active" });
  await save({ ...f.input, revision: 2, status: "draft" });
  assert.equal(
    (await db.query<{ status: string }>("select status from public.products where id=$1", [f.id]))
      .rows[0]!.status,
    "draft",
  );
});

test("duplicate variants and invalid stock reject the entire save", async () => {
  const f = await fixture();
  await assert.rejects(
    save({
      ...f.input,
      variants: [
        ...f.input.variants,
        { ...f.input.variants[0]!, id: randomUUID(), sku: randomUUID() },
      ],
    }),
    /unique constraint/,
  );
  await assert.rejects(
    save({ ...f.input, variants: [{ ...f.input.variants[0]!, stock_on_hand: -1 }] }),
    /INVALID_INPUT/,
  );
  assert.equal(
    (
      await db.query<{ revision: number }>("select revision from public.products where id=$1", [
        f.id,
      ])
    ).rows[0]!.revision,
    1,
  );
});

test("category/brand/size CRUD preserves references and prevents category cycles", async () => {
  const parent = await taxonomy("categories"),
    child = await taxonomy("categories", "Child", { parent_id: parent });
  await assert.rejects(
    taxonomy("categories", "Parent", { id: parent, parent_id: child }),
    /CATEGORY_CYCLE/,
  );
  const f = await fixture(),
    brand = await taxonomy("brands");
  await save({ ...f.input, category_ids: [child], brand_id: brand });
  for (const [kind, id] of [
    ["categories", child],
    ["brands", brand],
    ["sizes", f.size],
  ]) {
    await assert.rejects(
      service(() =>
        db.query("select public.admin_manage_taxonomy($1,$2,$3,true)", [
          admin,
          kind,
          JSON.stringify({ id, name: "Test", slug: "test", parent_id: null }),
        ]),
      ),
      /TAXONOMY_REFERENCED|foreign key/,
    );
  }
  const unused = await taxonomy("brands");
  await service(() =>
    db.query("select public.admin_manage_taxonomy($1,'brands',$2,true)", [
      admin,
      JSON.stringify({ id: unused, name: "Unused" }),
    ]),
  );
  assert.equal(
    (await db.query("select 1 from public.brands where id=$1", [unused])).rows.length,
    0,
  );
});

test("stock updates respect active reservations, timestamps and safe variant removal", async () => {
  const f = await fixture(5);
  await image(f.id);
  await save({ ...f.input, status: "active" });
  const cart = randomUUID();
  await db.query("insert into public.carts(id,guest_token_hash) values($1,$2)", [
    cart,
    randomUUID().replaceAll("-", "").repeat(2),
  ]);
  await db.query("insert into public.cart_items(cart_id,variant_id,quantity) values($1,$2,3)", [
    cart,
    f.variant,
  ]);
  await service(() => db.query("select public.reserve_stock($1,$2)", [cart, randomUUID()]));
  const stamp = (
    await db.query<{ stamp: string }>(
      "select updated_at::text as stamp from public.inventory where variant_id=$1",
      [f.variant],
    )
  ).rows[0]!.stamp;
  await assert.rejects(
    service(() =>
      db.query("select public.admin_update_stock($1,$2,2,$3)", [admin, f.variant, stamp]),
    ),
    /active reservations/,
  );
  await assert.rejects(
    save({
      ...f.input,
      revision: 2,
      status: "active",
      variants: [{ ...f.input.variants[0]!, is_active: false }],
    }),
    /ACTIVE_RESERVATION/,
  );
  await assert.rejects(
    save({ ...f.input, revision: 2, status: "active", variants: [] }),
    /VARIANT_REFERENCED/,
  );
  await service(() =>
    db.query("select public.admin_update_stock($1,$2,6,$3)", [admin, f.variant, stamp]),
  );
  await assert.rejects(
    service(() =>
      db.query("select public.admin_update_stock($1,$2,7,$3)", [admin, f.variant, stamp]),
    ),
    /STALE_STOCK/,
  );
  const inventory = await service(() =>
    db.query<{ data: { rows: { variant_id: string; reserved: number; available: number }[] } }>(
      "select public.admin_inventory_data($1) as data",
      [admin],
    ),
  );
  const row = inventory.rows[0]!.data.rows.find((r) => r.variant_id === f.variant);
  assert.equal(row?.reserved, 3);
  assert.equal(row.available, 3);
});

test("referenced products archive; unused zero-stock products physically delete and queue images", async () => {
  const used = await fixture(),
    order = randomUUID();
  await db.query(
    "insert into public.orders(id,checkout_key,email,customer_name,phone,shipping_address,delivery_zone_name,subtotal,delivery_fee,grand_total) values($1,$2,'test@example.invalid','Test','000','{\"line1\":\"Test\"}','Test',1000,0,1000)",
    [order, randomUUID()],
  );
  await db.query(
    "insert into public.order_items(order_id,variant_id,product_name,sku,colour_name,size_name,quantity,unit_price,line_total) values($1,$2,'Snapshot','Snapshot','Black','M',1,1000,1000)",
    [order, used.variant],
  );
  const archived = await service(() =>
    db.query<{ result: string }>("select public.admin_delete_product($1,$2,1) as result", [
      admin,
      used.id,
    ]),
  );
  assert.equal(archived.rows[0]!.result, "archived");
  assert.equal(
    (
      await db.query<{ price: string }>(
        "select unit_price::text as price from public.order_items where order_id=$1",
        [order],
      )
    ).rows[0]!.price,
    "1000.00",
  );
  await assert.rejects(
    save({
      ...used.input,
      revision: 2,
      variants: [{ ...used.input.variants[0]!, sku: "Changed" }],
    }),
    /VARIANT_REFERENCED/,
  );
  const fresh = await fixture(),
    path = `${fresh.id}/${randomUUID()}.webp`;
  await image(fresh.id, path);
  const deleted = await service(() =>
    db.query<{ result: string }>("select public.admin_delete_product($1,$2,1) as result", [
      admin,
      fresh.id,
    ]),
  );
  assert.equal(deleted.rows[0]!.result, "deleted");
  assert.equal(
    (await db.query("select 1 from public.products where id=$1", [fresh.id])).rows.length,
    0,
  );
  assert.equal(
    (await db.query("select 1 from private.storage_cleanup_jobs where storage_path=$1", [path]))
      .rows.length,
    1,
  );
});

test("image ownership, main selection, ordering and replacement cleanup are atomic", async () => {
  const f = await fixture(),
    firstPath = `${f.id}/${randomUUID()}.webp`,
    first = await image(f.id, firstPath),
    second = await image(f.id);
  await image(f.id, `${f.id}/${randomUUID()}.webp`, second, { is_main: true });
  assert.equal(
    (
      await db.query<{ id: string }>(
        "select id from public.product_images where product_id=$1 and is_main",
        [f.id],
      )
    ).rows[0]!.id,
    second,
  );
  await service(() =>
    db.query("select public.admin_image_mutation($1,$2,'',$3)", [
      admin,
      f.id,
      JSON.stringify({ order: [second, first] }),
    ]),
  );
  assert.equal(
    (
      await db.query<{ id: string }>(
        "select id from public.product_images where product_id=$1 order by sort_order",
        [f.id],
      )
    ).rows[0]!.id,
    second,
  );
  await assert.rejects(image(randomUUID(), firstPath, first), /NOT_FOUND/);
  await image(f.id, `${f.id}/${randomUUID()}.webp`, first);
  assert.equal(
    (
      await db.query("select 1 from private.storage_cleanup_jobs where storage_path=$1", [
        firstPath,
      ])
    ).rows.length,
    1,
  );
});

test("price and stock input validation uses exact, bounded values", () => {
  assert.equal(normalizePrice("12.3"), "12.30");
  assert.equal(discountPercentage("999.00", "799.00"), "20.02");
  const valid = {
    id: null,
    revision: null,
    name: "Test",
    slug: "test",
    description: "",
    brand_id: null,
    base_price: "100.00",
    discounted_price: null,
    is_featured: false,
    status: "draft",
    category_ids: [],
    colours: [],
    variants: [],
  };
  for (const price of ["0.00", "-1.00", "1.001", "NaN"])
    assert.equal(productInputSchema.safeParse({ ...valid, base_price: price }).success, false);
  for (const sale of ["0.00", "100.00", "101.00"])
    assert.equal(productInputSchema.safeParse({ ...valid, discounted_price: sale }).success, false);
});

test("upload intents survive failures, defer cleanup and clear when an image is recorded", async () => {
  const f = await fixture(),
    path = `${f.id}/${randomUUID()}.webp`;
  await service(() => db.query("select public.admin_queue_unused_image($1,$2)", [admin, path]));
  assert.equal(
    (
      await db.query(
        "select 1 from private.storage_cleanup_jobs where storage_path=$1 and not_before>now()",
        [path],
      )
    ).rows.length,
    1,
  );
  const jobs = await service(() =>
    db.query<{ data: { storage_path: string }[] }>("select public.admin_cleanup_jobs($1) as data", [
      admin,
    ]),
  );
  assert.equal(
    jobs.rows[0]!.data.some((j) => j.storage_path === path),
    false,
  );
  await image(f.id, path);
  assert.equal(
    (await db.query("select 1 from private.storage_cleanup_jobs where storage_path=$1", [path]))
      .rows.length,
    0,
  );
});

test("product edits cannot restore stock consumed outside the admin product revision", async () => {
  const f = await fixture(5);
  await service(() =>
    db.query("update public.inventory set stock_on_hand=2 where variant_id=$1", [f.variant]),
  );
  await assert.rejects(save({ ...f.input, description: "Unrelated edit" }), /STALE_STOCK/);
  assert.equal(
    (
      await db.query<{ quantity: number }>(
        "select stock_on_hand as quantity from public.inventory where variant_id=$1",
        [f.variant],
      )
    ).rows[0]!.quantity,
    2,
  );
});
