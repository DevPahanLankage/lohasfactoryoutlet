import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "../scripts/database-harness";

let db: PGlite;
const alice = randomUUID(), bob = randomUUID(), admin = randomUUID();
let variant: string, product: string, colour: string, size: string;

before(async () => {
  db = await createTestDatabase();
  for (const id of [alice, bob, admin]) await db.query("insert into auth.users(id) values ($1)", [id]);
  await db.query("insert into private.admin_users(user_id) values ($1)", [admin]);
  product = (await db.query<{ id: string }>("insert into public.products(name,slug,status,base_price) values ('Test product','test-product','active',1000.00) returning id")).rows[0]!.id;
  colour = (await db.query<{ id: string }>("insert into public.product_colours(product_id,name) values ($1,'Green') returning id", [product])).rows[0]!.id;
  size = (await db.query<{ id: string }>("insert into public.sizes(name) values ('M') returning id")).rows[0]!.id;
  variant = (await db.query<{ id: string }>("insert into public.product_variants(product_id,colour_id,size_id,sku,is_active) values ($1,$2,$3,'TEST-GREEN-M',true) returning id", [product, colour, size])).rows[0]!.id;
  await db.query("insert into public.inventory(variant_id,stock_on_hand) values ($1,5)", [variant]);
});
after(async () => { await db.close(); });

async function asRole<T>(role: "anon" | "authenticated" | "service_role", user: string | null, operation: () => Promise<T>) {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  try { return await operation(); }
  finally { await db.exec("reset role"); await db.query("select set_config('request.jwt.claim.sub', '', false)"); }
}

async function cart(quantity: number, userId: string = alice) {
  const id = (await db.query<{ id: string }>("insert into public.carts(user_id) values ($1) returning id", [userId])).rows[0]!.id;
  await db.query("insert into public.cart_items(cart_id,variant_id,quantity) values ($1,$2,$3)", [id, variant, quantity]);
  return id;
}

async function order(cartId: string | null = null, userId: string | null = alice) {
  return (await db.query<{ id: string; order_number: string }>(`
    insert into public.orders(checkout_key,user_id,cart_id,email,customer_name,phone,shipping_address,
      delivery_zone_name,subtotal,delivery_fee,grand_total)
    values ($1,$2,$3,'test@example.test','Test customer','0700000000','{"line1":"Test address"}', 'Test zone',2000,350,2350)
    returning id,order_number`, [randomUUID(), userId, cartId])).rows[0]!;
}

test("all application tables have RLS; no public financial mutation or reservation RPC grants", async () => {
  const rows = await db.query<{ tablename: string }>("select tablename from pg_tables where schemaname in ('public','private') and not rowsecurity");
  assert.deepEqual(rows.rows, []);
  const grants = await db.query<{ table_name: string }>(`select table_name from information_schema.role_table_grants
    where grantee in ('anon','authenticated') and privilege_type in ('INSERT','UPDATE','DELETE')
    and table_schema='public' and table_name in ('orders','order_items','inventory','payment_transactions','refunds','stock_reservations','stock_reservation_items','carts','cart_items')`);
  assert.deepEqual(grants.rows, []);
  await asRole("anon", null, async () => {
    await assert.rejects(db.query("select public.reserve_stock($1,$2)", [randomUUID(), randomUUID()]), /permission denied/);
    await assert.rejects(db.query("select * from public.orders"), /permission denied/);
  });
});

test("anonymous catalogue reads exclude drafts and their children", async () => {
  const draft = (await db.query<{ id: string }>("insert into public.products(name,slug,base_price) values ('Draft','draft',1) returning id")).rows[0]!.id;
  await db.query("insert into public.product_colours(product_id,name) values ($1,'Hidden')", [draft]);
  await asRole("anon", null, async () => {
    assert.equal((await db.query("select id from public.products")).rows.length, 1);
    assert.equal((await db.query("select id from public.product_colours")).rows.length, 1);
    await assert.rejects(db.query("select * from public.inventory"), /permission denied/);
    await assert.rejects(db.query("insert into public.products(name,slug,base_price) values ('X','x',1)"), /permission denied/);
  });
});

test("admin authorization uses private membership and revocation takes effect immediately", async () => {
  await asRole("authenticated", alice, async () => {
    assert.equal((await db.query<{ value: boolean }>("select public.is_admin() as value")).rows[0]!.value, false);
    await assert.rejects(db.query("insert into private.admin_users(user_id) values ($1)", [alice]), /permission denied/);
    await assert.rejects(db.query("insert into public.products(name,slug,base_price) values ('X','x',1)"), /row-level security/);
  });
  await asRole("authenticated", admin, async () => {
    assert.equal((await db.query<{ value: boolean }>("select public.is_admin() as value")).rows[0]!.value, true);
    assert.equal((await db.query("select * from public.products")).rows.length, 2);
    await db.query("insert into public.brands(name,slug) values ('Test brand','test-brand')");
  });
  await db.query("delete from private.admin_users where user_id=$1", [admin]);
  await asRole("authenticated", admin, async () => {
    assert.equal((await db.query<{ value: boolean }>("select public.is_admin() as value")).rows[0]!.value, false);
  });
  await db.query("insert into private.admin_users(user_id) values ($1)", [admin]);
});

test("customer profiles and addresses enforce ownership, including reassignment", async () => {
  await asRole("authenticated", alice, async () => {
    await db.query("insert into public.customer_profiles(user_id,full_name) values ($1,'Alice')", [alice]);
    await db.query("insert into public.customer_addresses(user_id,recipient,phone,line1,city,district) values ($1,'Alice','0700000000','Test','Test','Test')", [alice]);
    await assert.rejects(db.query("update public.customer_profiles set user_id=$1 where user_id=$2", [bob, alice]), /row-level security/);
    await assert.rejects(db.query("update public.customer_addresses set user_id=$1", [bob]), /row-level security/);
  });
  await asRole("authenticated", bob, async () => {
    assert.equal((await db.query("select * from public.customer_profiles")).rows.length, 0);
    assert.equal((await db.query("select * from public.customer_addresses")).rows.length, 0);
  });
});

test("orders and child snapshots are visible only to their customer; guests have no direct access", async () => {
  const owned = await order();
  await order(null, null);
  await db.query("insert into public.order_items(order_id,variant_id,product_name,sku,colour_name,size_name,quantity,unit_price,line_total) values ($1,$2,'Original name','TEST-GREEN-M','Green','M',2,1000,2000)", [owned.id, variant]);
  await asRole("authenticated", alice, async () => {
    assert.equal((await db.query("select id from public.orders")).rows.length, 1);
    assert.equal((await db.query("select id from public.order_items")).rows.length, 1);
    await assert.rejects(db.query("update public.orders set payment_status='paid' where id=$1", [owned.id]), /permission denied/);
  });
  await asRole("authenticated", bob, async () => {
    assert.equal((await db.query("select id from public.orders")).rows.length, 0);
    assert.equal((await db.query("select id from public.order_items")).rows.length, 0);
    assert.equal((await db.query("select id from public.order_status_history")).rows.length, 0);
  });
});

test("order snapshots survive catalogue changes, forbid edits, and record separate status history", async () => {
  const o = await order();
  await db.query("insert into public.order_items(order_id,variant_id,product_name,sku,colour_name,size_name,quantity,unit_price,line_total) values ($1,$2,'Original name','TEST-GREEN-M','Green','M',2,1000,2000)", [o.id, variant]);
  await db.query("update public.products set name='Changed name',base_price=1500 where id=$1", [product]);
  assert.equal((await db.query<{ unit_price: string }>("select unit_price::text as unit_price from public.order_items where order_id=$1", [o.id])).rows[0]!.unit_price, "1000.00");
  await assert.rejects(db.query("update public.order_items set unit_price=1 where order_id=$1", [o.id]), /immutable/);
  await assert.rejects(db.query("delete from public.order_items where order_id=$1", [o.id]), /immutable/);
  await assert.rejects(db.query("update public.orders set delivery_fee=1,grand_total=2001 where id=$1", [o.id]), /immutable/);
  await assert.rejects(db.query("delete from public.orders where id=$1", [o.id]), /immutable/);
  await db.query("update public.orders set order_status='confirmed' where id=$1", [o.id]);
  assert.equal((await db.query<{ payment_status: string }>("select payment_status from public.orders where id=$1", [o.id])).rows[0]!.payment_status, "unpaid");
  assert.equal((await db.query("select * from public.order_status_history where order_id=$1", [o.id])).rows.length, 2);
  await assert.rejects(db.query("update public.order_status_history set to_status='shipped' where order_id=$1", [o.id]), /immutable/);
});

test("financial, variant and number constraints reject inconsistent data", async () => {
  await assert.rejects(db.query("update public.products set base_price='NaN' where id=$1", [product]), /check constraint/);
  await assert.rejects(db.query("update public.inventory set stock_on_hand=-1 where variant_id=$1", [variant]), /active reservations|check constraint/);
  await assert.rejects(db.query("insert into public.product_variants(product_id,colour_id,size_id,sku) values ($1,$2,$3,'DUPLICATE')", [product, colour, size]), /unique constraint/);
  const other = (await db.query<{ id: string }>("insert into public.products(name,slug,base_price) values ('Other','other',1) returning id")).rows[0]!.id;
  await assert.rejects(db.query("insert into public.product_variants(product_id,colour_id,size_id,sku) values ($1,$2,$3,'BAD-COLOUR')", [other, colour, size]), /foreign key/);
  const numbers = new Set<string>();
  for (let i = 0; i < 20; i++) numbers.add((await order()).order_number);
  assert.equal(numbers.size, 20);
  const o = await order();
  const invoice = await db.query<{ invoice_number: string }>("insert into public.invoices(order_id,seller_snapshot,buyer_snapshot,subtotal,delivery_fee,grand_total) values ($1,'{\"name\":\"Test store\"}','{\"name\":\"Test buyer\"}',2000,350,2350) returning invoice_number", [o.id]);
  assert.match(invoice.rows[0]!.invoice_number, /^LI-\d{12}$/);
  await assert.rejects(db.query("update public.invoices set invoice_number='CHANGED' where order_id=$1", [o.id]), /immutable/);
});

test("reservations prevent overselling, retry idempotently, release and consume once", async () => {
  const a = await cart(3), b = await cart(3, bob), key = randomUUID();
  const reserve = async (id: string, attempt = randomUUID()) => asRole("service_role", null, async () =>
    (await db.query<{ id: string }>("select public.reserve_stock($1,$2) as id", [id, attempt])).rows[0]!.id);
  const hold = await reserve(a, key);
  assert.equal(await reserve(a, key), hold);
  await assert.rejects(reserve(a), /already has an active reservation/);
  await assert.rejects(reserve(b), /Insufficient stock/);
  await assert.rejects(db.query("update public.inventory set stock_on_hand=2 where variant_id=$1", [variant]), /active reservations/);
  await asRole("authenticated", alice, async () => {
    await assert.rejects(db.query("select public.consume_stock($1,$2)", [hold, randomUUID()]), /permission denied/);
    assert.equal((await db.query("select id from public.stock_reservations")).rows.length, 0);
    await assert.rejects(db.query("select guest_token_hash from public.carts"), /permission denied/);
  });
  await asRole("service_role", null, () => db.query("select public.release_stock($1)", [hold]));
  const second = await reserve(b);
  const o = await order(b, bob);
  await db.query("insert into public.order_items(order_id,variant_id,product_name,sku,colour_name,size_name,quantity,unit_price,line_total) values ($1,$2,'Snapshot','TEST-GREEN-M','Green','M',3,1000,3000)", [o.id, variant]);
  await asRole("service_role", null, () => db.query("select public.consume_stock($1,$2)", [second, o.id]));
  await asRole("service_role", null, () => db.query("select public.consume_stock($1,$2)", [second, o.id]));
  assert.equal((await db.query<{ stock_on_hand: number }>("select stock_on_hand from public.inventory where variant_id=$1", [variant])).rows[0]!.stock_on_hand, 2);
  await assert.rejects(asRole("service_role", null, () => db.query("select public.release_stock($1)", [second])), /cannot be released/);
  await db.query("update public.carts set status='abandoned' where id=$1", [a]);
});

test("expired holds are ignored and cannot consume inventory", async () => {
  const a = await cart(2), b = await cart(2, bob);
  const hold = (await asRole("service_role", null, () => db.query<{ id: string }>("select public.reserve_stock($1,$2) as id", [a, randomUUID()]))).rows[0]!.id;
  await db.query("update public.stock_reservations set created_at=now()-interval '2 hours', expires_at=now()-interval '1 hour' where id=$1", [hold]);
  const next = await asRole("service_role", null, () => db.query<{ id: string }>("select public.reserve_stock($1,$2) as id", [b, randomUUID()]));
  assert.ok(next.rows[0]!.id);
  await assert.rejects(asRole("service_role", null, () => db.query("select public.consume_stock($1,$2)", [hold, randomUUID()])), /expired or unavailable/);
  await asRole("service_role", null, () => db.query("select public.release_stock($1)", [next.rows[0]!.id]));
  await db.query("update public.carts set status='abandoned' where id in ($1,$2)", [a,b]);
});

test("private storage restricts catalogue writes to admins and blocks invoice reads", async () => {
  await db.query("insert into storage.objects(bucket_id,name) values ('invoices','private.pdf')");
  await asRole("authenticated", alice, async () => {
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('catalogue','test.webp')"), /row-level security/);
    assert.equal((await db.query("select * from storage.objects where bucket_id='invoices'")).rows.length, 0);
  });
  await asRole("authenticated", admin, async () => {
    await db.query("insert into storage.objects(bucket_id,name) values ('catalogue','test.webp')");
    await db.query("update storage.objects set name='updated.webp' where bucket_id='catalogue'");
    await assert.rejects(db.query("update storage.objects set bucket_id='invoices' where bucket_id='catalogue'"), /row-level security/);
    await db.query("delete from storage.objects where bucket_id='catalogue'");
  });
});

test("guest tracking credentials are hashed, private and inaccessible to customer roles", async () => {
  const guestOrder = await order(null, null);
  await asRole("service_role", null, () => db.query("insert into private.order_access_tokens(order_id,token_hash,expires_at) values ($1,$2,now()+interval '1 day')", [guestOrder.id, "a".repeat(64)]));
  await asRole("authenticated", alice, async () => {
    await assert.rejects(db.query("select * from private.order_access_tokens"), /permission denied/);
  });
  await asRole("anon", null, async () => {
    await assert.rejects(db.query("select * from private.order_access_tokens"), /permission denied/);
  });
});
