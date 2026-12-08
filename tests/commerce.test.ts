import test, { before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase } from "../scripts/database-harness";
import { seedStorefrontTestData } from "../scripts/storefront-test-data";
import {
  cartSchema,
  orderSchema,
  quoteSchema,
  checkoutInputSchema,
  invoiceSchema,
} from "../src/features/commerce/contracts";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import {
  applyVerifiedWebhook,
  initiatePayment,
  safePaymentRedirect,
} from "../src/features/payments/server/processor";
import { FixtureGateway } from "./fixtures/payment-gateway";
import { renderInvoice } from "../src/features/commerce/server/invoice";
import { PDFDocument } from "pdf-lib";
import { writeFile } from "node:fs/promises";
let db: PGlite,
  f: Awaited<ReturnType<typeof seedStorefrontTestData>>,
  user: string,
  admin: string;
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
let hash: string;
before(async () => {
  db = await createTestDatabase();
});
after(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.exec("begin");
  f = await seedStorefrontTestData(db);
  user = randomUUID();
  admin = randomUUID();
  hash = sha(randomBytes(32).toString("base64url"));
  await db.query("insert into auth.users(id) values($1),($2)", [user, admin]);
  await db.query("insert into private.admin_users(user_id) values($1)", [
    admin,
  ]);
});
afterEach(async () => {
  await db.exec("rollback");
});
async function rpc(name: string, args: Record<string, unknown> = {}) {
  const metadata = await db.query<{ names: string[] | null }>(
    "select proargnames as names from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1",
    [name],
  );
  const names = (metadata.rows[0]?.names ?? []).filter((n) =>
    Object.hasOwn(args, n),
  );
  await db.exec("savepoint rpc_call; set local role service_role");
  try {
    const result = await db.query<{ data: unknown }>(
      `select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(",")}) as data`,
      names.map((n) =>
        args[n] !== null && typeof args[n] === "object"
          ? JSON.stringify(args[n])
          : args[n],
      ),
    );
    await db.exec("reset role; release savepoint rpc_call");
    return result.rows[0]!.data;
  } catch (e) {
    await db.exec(
      "rollback to savepoint rpc_call; reset role; release savepoint rpc_call",
    );
    throw e;
  }
}
async function mutate(action = "add", extra: Record<string, unknown> = {}) {
  const candidate = sha(randomBytes(32).toString("base64url"));
  const result = (await rpc("commerce_mutate_cart", {
    p_action: action,
    p_new_guest_hash: candidate,
    p_guest_hash: hash,
    p_variant_id: f.variants[0]!,
    p_quantity: 1,
    ...extra,
  })) as { cart: unknown; rotated: boolean };
  if (result.rotated && !extra.p_user_id) hash = candidate;
  return cartSchema.parse(result.cart);
}
const customer = {
  full_name: "Validation customer",
  email: "customer@example.test",
  phone: "0701581227",
};
async function checkout(extra: Record<string, unknown> = {}) {
  const cart = await mutate();
  const fulfilment = { method: "pickup", district: "" };
  const quote = quoteSchema.parse(
    await rpc("commerce_quote", {
      p_cart_id: cart.id,
      p_guest_hash: hash,
      p_fulfilment: fulfilment,
    }),
  );
  const args = {
    p_cart_id: cart.id,
    p_guest_hash: hash,
    p_checkout_key: randomUUID(),
    p_expected_quote: quote.quote_key,
    p_customer: customer,
    p_fulfilment: fulfilment,
    p_code: "",
    p_provider: "fixture_gateway",
    p_order_token_hash: hash,
    ...extra,
  };
  return {
    order: orderSchema.parse(await rpc("commerce_checkout", args)),
    args,
    cart,
  };
}
function event(
  order: ReturnType<typeof orderSchema.parse>,
  extra: Record<string, unknown> = {},
) {
  return {
    provider: "fixture_gateway",
    eventId: randomUUID(),
    providerReference: `fixture-${order.id}`,
    orderId: order.id,
    amount: order.grand_total,
    currency: "LKR",
    status: "succeeded",
    ...extra,
  };
}
async function pay(
  order: ReturnType<typeof orderSchema.parse>,
  extra: Record<string, unknown> = {},
) {
  const e = event(order, extra);
  await rpc("commerce_payment_event", {
    p_event: e,
    p_payload_sha256: sha(JSON.stringify(e)),
  });
  return e;
}

test("guest bag persists by hash; cross-guest changes and unknown variants cannot access it", async () => {
  const bag = await mutate();
  assert.equal(bag.count, 1);
  assert.equal(
    cartSchema.parse(await rpc("commerce_cart", { p_guest_hash: hash })).id,
    bag.id,
  );
  assert.equal(
    await rpc("commerce_cart", { p_guest_hash: sha("wrong") }),
    null,
  );
  await assert.rejects(
    rpc("commerce_quote", {
      p_cart_id: bag.id,
      p_guest_hash: sha("wrong"),
      p_fulfilment: { method: "pickup", district: "" },
    }),
    /ACCESS_DENIED/,
  );
  await assert.rejects(
    mutate("add", { p_variant_id: randomUUID() }),
    /VARIANT_UNAVAILABLE/,
  );
});
test("cart add/set/remove/change validates stock and variants atomically", async () => {
  let bag = await mutate();
  await assert.rejects(mutate("add"), /INSUFFICIENT_STOCK/);
  bag = await mutate("change", {
    p_previous_variant_id: f.variants[0],
    p_variant_id: f.variants[2],
    p_quantity: 2,
  });
  assert.equal(bag.items[0]!.size, "M");
  assert.equal(bag.count, 2);
  await assert.rejects(
    mutate("set", { p_variant_id: f.variants[2], p_quantity: 4 }),
    /INSUFFICIENT_STOCK/,
  );
  bag = await mutate("remove", { p_variant_id: f.variants[2] });
  assert.equal(bag.count, 0);
});
test("login merges guest and authenticated carts and restoration uses actual account ownership", async () => {
  const guest = await mutate();
  await mutate("add", {
    p_user_id: user,
    p_guest_hash: undefined,
    p_variant_id: f.variants[2],
    p_quantity: 1,
  });
  const bag = await mutate("resolve", { p_user_id: user });
  assert.equal(bag.count, 2);
  assert.ok(bag.notice);
  assert.equal(
    cartSchema.parse(await rpc("commerce_cart", { p_user_id: user })).id,
    bag.id,
  );
  assert.equal(await rpc("commerce_cart", { p_guest_hash: hash }), null);
  assert.notEqual(guest.id, bag.id);
});
test("price changes require explicit review and unpublished variants cannot be quoted or added", async () => {
  const bag = await mutate();
  await db.query(
    "update public.products set discounted_price=1900 where id=$1",
    [f.product],
  );
  const changed = cartSchema.parse(
    await rpc("commerce_cart", { p_guest_hash: hash }),
  );
  assert.equal(changed.items[0]!.issue, "price_changed");
  await assert.rejects(
    rpc("commerce_quote", {
      p_cart_id: bag.id,
      p_guest_hash: hash,
      p_fulfilment: { method: "pickup", district: "" },
    }),
    /CART_REVIEW_REQUIRED/,
  );
  await mutate("accept_prices");
  await db.query("update public.products set status='draft' where id=$1", [
    f.product,
  ]);
  await assert.rejects(mutate(), /VARIANT_UNAVAILABLE/);
  assert.equal(
    cartSchema.parse(await rpc("commerce_cart", { p_guest_hash: hash }))
      .items[0]!.issue,
    "unavailable",
  );
});
test("pickup/delivery/zone configuration and quote changes are authoritative", async () => {
  const bag = await mutate();
  const quote = async (method: string, district = "") =>
    quoteSchema.parse(
      await rpc("commerce_quote", {
        p_cart_id: bag.id,
        p_guest_hash: hash,
        p_fulfilment: { method, district },
      }),
    );
  assert.equal((await quote("pickup")).delivery_fee, "0.00");
  assert.equal((await quote("delivery", "Colombo")).delivery_fee, "400.00");
  await rpc("admin_commerce_settings", {
    p_actor_id: admin,
    p_settings: {
      default_delivery_fee: "500.00",
      pickup_instructions: "Call before collection.",
      reservation_seconds: 600,
      zones: [
        {
          id: null,
          name: "Local",
          districts: ["Colombo"],
          fee: "250.00",
          free_over: null,
          is_active: true,
        },
      ],
    },
  });
  assert.equal((await quote("delivery", "Colombo")).delivery_fee, "250.00");
  assert.equal((await quote("delivery", "Galle")).delivery_fee, "500.00");
  await assert.rejects(quote("delivery"), /INVALID_ADDRESS/);
});
test("checkout creates immutable order/items/payment/hold, retries return same order", async () => {
  const { order, args } = await checkout();
  assert.equal(order.payment_status, "pending");
  assert.equal(order.invoice, null);
  assert.equal(order.reservation?.status, "active");
  const retried = orderSchema.parse(await rpc("commerce_checkout", args));
  assert.equal(retried.id, order.id);
  assert.equal((await db.query("select * from public.orders")).rows.length, 1);
  assert.equal(
    (await db.query("select * from public.stock_reservations")).rows.length,
    1,
  );
  await assert.rejects(
    rpc("commerce_invoice", { p_order_id: order.id, p_token_hash: hash }),
    /INVOICE_NOT_AVAILABLE/,
  );
  await assert.rejects(
    db.query("update public.order_items set unit_price=1 where order_id=$1", [
      order.id,
    ]),
    /immutable/,
  );
});
test("one-cent promotions allocate exactly across variants and pending redemptions cannot exceed the limit", async () => {
  await mutate();
  await mutate("add", { p_variant_id: f.variants[2] });
  const bag = await mutate("add", { p_variant_id: f.variants[3] });
  await db.query(
    "insert into public.promotions(code,name,kind,fixed_amount,max_redemptions,starts_at,ends_at,is_active) values('CENT','One cent','fixed',0.01,1,now()-interval '1 day',now()+interval '1 day',true)",
  );
  const fulfilment = { method: "pickup", district: "" };
  const quote = quoteSchema.parse(
    await rpc("commerce_quote", {
      p_cart_id: bag.id,
      p_guest_hash: hash,
      p_fulfilment: fulfilment,
      p_code: "CENT",
    }),
  );
  assert.equal(quote.discount_total, "0.01");
  assert.equal(quote.grand_total, "5999.99");
  const order = orderSchema.parse(
    await rpc("commerce_checkout", {
      p_cart_id: bag.id,
      p_guest_hash: hash,
      p_checkout_key: randomUUID(),
      p_expected_quote: quote.quote_key,
      p_customer: customer,
      p_fulfilment: fulfilment,
      p_code: "CENT",
      p_provider: "fixture_gateway",
      p_order_token_hash: hash,
    }),
  );
  const totals = await db.query<{ discount: string; lines: string }>(
    "select sum(discount_total)::text as discount,sum(line_total)::text as lines from public.order_items where order_id=$1",
    [order.id],
  );
  assert.deepEqual(totals.rows[0], { discount: "0.01", lines: "5999.99" });
  const secondHash = sha("second-discount-bag");
  const second = (await rpc("commerce_mutate_cart", {
    p_action: "add",
    p_new_guest_hash: secondHash,
    p_variant_id: f.variants[2],
    p_quantity: 1,
  })) as { cart: { id: string } };
  await assert.rejects(
    rpc("commerce_quote", {
      p_cart_id: second.cart.id,
      p_guest_hash: secondHash,
      p_fulfilment: fulfilment,
      p_code: "CENT",
    }),
    /PROMOTION_EXHAUSTED/,
  );
  await pay(order);
  const invoice = invoiceSchema.parse(
    await rpc("commerce_invoice", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(invoice.discount_total, "0.01");
  assert.ok((await renderInvoice(invoice)).length > 1000);
});

test("percentage promotions respect product scope, minimum, cap, active window and immutable discount snapshots", async () => {
  const colour = randomUUID(),
    variant = randomUUID(),
    promo = randomUUID();
  await db.query(
    "insert into public.product_colours(id,product_id,name) values($1,$2,'Accessory')",
    [colour, f.wallet],
  );
  await db.query(
    "insert into public.product_variants(id,product_id,colour_id,size_id,sku,is_active) values($1,$2,$3,$4,$5,true)",
    [variant, f.wallet, colour, f.s, `WALLET-${variant}`],
  );
  await db.query(
    "insert into public.inventory(variant_id,stock_on_hand) values($1,2)",
    [variant],
  );
  await mutate();
  const bag = await mutate("add", { p_variant_id: variant });
  await db.query(
    "insert into public.promotions(id,code,name,kind,percentage,minimum_subtotal,maximum_discount,starts_at,ends_at,is_active) values($1,'SCOPED','Scoped discount','percentage',33.33,7000,500.01,now()-interval '1 day',now()+interval '1 day',true)",
    [promo],
  );
  await db.query(
    "insert into public.promotion_products(promotion_id,product_id) values($1,$2)",
    [promo, f.product],
  );
  const args = {
    p_cart_id: bag.id,
    p_guest_hash: hash,
    p_fulfilment: { method: "pickup", district: "" },
    p_code: "SCOPED",
  };
  await assert.rejects(rpc("commerce_quote", args), /INVALID_PROMOTION/);
  await db.query(
    "update public.promotions set minimum_subtotal=1000 where id=$1",
    [promo],
  );
  await db.query(
    "update public.promotions set starts_at=now()-interval '2 days',ends_at=now()-interval '1 day' where id=$1",
    [promo],
  );
  await assert.rejects(rpc("commerce_quote", args), /INVALID_PROMOTION/);
  await db.query(
    "update public.promotions set ends_at=now()+interval '1 day' where id=$1",
    [promo],
  );
  const quote = quoteSchema.parse(await rpc("commerce_quote", args));
  assert.equal(quote.subtotal, "6000.00");
  assert.equal(quote.discount_total, "500.01");
  assert.equal(quote.grand_total, "5499.99");
  const order = orderSchema.parse(
    await rpc("commerce_checkout", {
      ...args,
      p_checkout_key: randomUUID(),
      p_expected_quote: quote.quote_key,
      p_customer: customer,
      p_provider: "fixture_gateway",
      p_order_token_hash: hash,
    }),
  );
  assert.equal(
    order.items.find((i) => i.product_name === "Everyday wallet")!
      .discount_total,
    "0.00",
  );
  await db.query("update public.promotions set percentage=10 where id=$1", [
    promo,
  ]);
  assert.equal(
    (
      await db.query<{ amount: string }>(
        "select amount::text from public.order_discounts where order_id=$1",
        [order.id],
      )
    ).rows[0]!.amount,
    "500.01",
  );
  await pay(order);
  const invoice = invoiceSchema.parse(
    await rpc("commerce_invoice", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(invoice.discount_total, "500.01");
  assert.ok((await renderInvoice(invoice)).length > 1000);
});

test("concurrent-change acknowledgement is checked again before reservation", async () => {
  const bag = await mutate();
  const q = quoteSchema.parse(
    await rpc("commerce_quote", {
      p_cart_id: bag.id,
      p_guest_hash: hash,
      p_fulfilment: { method: "pickup", district: "" },
    }),
  );
  await db.query(
    "update public.store_settings set reservation_seconds=800 where id",
  );
  await db.query(
    "update public.products set discounted_price=1800 where id=$1",
    [f.product],
  );
  await assert.rejects(
    rpc("commerce_checkout", {
      p_cart_id: bag.id,
      p_guest_hash: hash,
      p_checkout_key: randomUUID(),
      p_expected_quote: q.quote_key,
      p_customer: customer,
      p_fulfilment: { method: "pickup", district: "" },
      p_code: "",
      p_provider: "fixture_gateway",
      p_order_token_hash: hash,
    }),
    /CART_REVIEW_REQUIRED|QUOTE_CHANGED/,
  );
  assert.equal(
    (await db.query("select * from public.stock_reservations")).rows.length,
    0,
  );
});
test("verified payment consumes once, allocates a unique immutable invoice and ignores success replays", async () => {
  const { order, args } = await checkout();
  const e = await pay(order);
  await rpc("commerce_payment_event", {
    p_event: e,
    p_payload_sha256: sha(JSON.stringify(e)),
  });
  await pay(order, { eventId: randomUUID() });
  const paid = orderSchema.parse(
    await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(paid.payment_status, "paid");
  assert.equal(paid.reservation?.status, "consumed");
  assert.ok(paid.invoice);
  assert.equal(
    (
      await db.query<{ quantity: number }>(
        "select stock_on_hand as quantity from public.inventory where variant_id=$1",
        [f.variants[0]!],
      )
    ).rows[0]!.quantity,
    0,
  );
  assert.equal(
    (await db.query("select * from public.invoices")).rows.length,
    1,
  );
  assert.equal(
    orderSchema.parse(await rpc("commerce_checkout", args)).id,
    order.id,
  );
  const invoice = invoiceSchema.parse(
    await rpc("commerce_invoice", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(invoice.grand_total, "2000.00");
});
test("incorrect payment amounts/currency/order references and event payload replays roll back", async () => {
  const { order } = await checkout();
  for (const extra of [{ amount: "1.00" }, { currency: "USD" }])
    await assert.rejects(
      pay(order, extra),
      /PAYMENT_MISMATCH|INVALID_PAYMENT_EVENT/,
    );
  const e = await pay(order);
  await assert.rejects(
    rpc("commerce_payment_event", {
      p_event: e,
      p_payload_sha256: sha("tampered"),
    }),
    /PAYMENT_REPLAY/,
  );
});
test("payment failure/cancellation releases holds and never issues a paid invoice", async () => {
  const { order } = await checkout();
  await pay(order, { status: "failed" });
  const failed = orderSchema.parse(
    await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(failed.payment_status, "failed");
  assert.equal(failed.reservation?.status, "released");
  assert.equal(failed.invoice, null);
  const restored = await mutate("resolve");
  assert.equal(restored.count, 1);
  assert.notEqual(restored.id, order.id);
});
test("expiry is server enforced and late captured payment enters refund review without stock consumption", async () => {
  const { order } = await checkout();
  await db.query(
    "update public.stock_reservations set created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where order_id=$1",
    [order.id],
  );
  await pay(order);
  const late = orderSchema.parse(
    await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(late.payment_status, "refund_pending");
  assert.equal(late.invoice, null);
  assert.equal(late.payment?.review_required, true);
  assert.equal(
    (
      await db.query<{ stock: number }>(
        "select stock_on_hand as stock from public.inventory where variant_id=$1",
        [f.variants[0]!],
      )
    ).rows[0]!.stock,
    1,
  );
});
test("verified refunds serialize totals, deduplicate references and never exceed capture", async () => {
  const { order } = await checkout();
  await pay(order);
  const refund = {
    status: "refunded",
    refundReference: "refund-one",
    refundAmount: "500.00",
  };
  await pay(order, refund);
  await pay(order, refund);
  assert.equal(
    orderSchema.parse(
      await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
    ).payment_status,
    "partially_refunded",
  );
  await assert.rejects(
    pay(order, {
      status: "refunded",
      refundReference: "refund-two",
      refundAmount: "1600.00",
    }),
    /REFUND_EXCEEDS_CAPTURE/,
  );
  await pay(order, {
    status: "refunded",
    refundReference: "refund-two",
    refundAmount: "1500.00",
  });
  assert.equal(
    orderSchema.parse(
      await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
    ).payment_status,
    "refunded",
  );
});
test("guest capabilities, customer ownership and administrator membership protect orders/settings", async () => {
  const { order } = await checkout();
  await assert.rejects(
    rpc("commerce_order", { p_order_id: order.id, p_token_hash: sha("wrong") }),
    /ACCESS_DENIED/,
  );
  await assert.rejects(
    rpc("commerce_order", { p_order_id: order.id, p_user_id: user }),
    /ACCESS_DENIED/,
  );
  await assert.rejects(
    rpc("admin_commerce_orders", { p_actor_id: user }),
    /ACCESS_DENIED|ADMIN_REQUIRED/,
  );
  await assert.rejects(
    rpc("admin_commerce_status", {
      p_actor_id: admin,
      p_order_id: order.id,
      p_status: "confirmed",
    }),
    /PAYMENT_NOT_VERIFIED/,
  );
  await pay(order);
  await rpc("admin_commerce_status", {
    p_actor_id: admin,
    p_order_id: order.id,
    p_status: "confirmed",
  });
  await rpc("admin_commerce_status", {
    p_actor_id: admin,
    p_order_id: order.id,
    p_status: "processing",
  });
  await rpc("admin_commerce_status", {
    p_actor_id: admin,
    p_order_id: order.id,
    p_status: "completed",
  });
  await assert.rejects(
    rpc("admin_commerce_status", {
      p_actor_id: admin,
      p_order_id: order.id,
      p_status: "pending",
    }),
    /STATUS_TRANSITION_NOT_ALLOWED/,
  );
});
test("durable notifications acknowledge idempotently and rate limits persist rejected attempts", async () => {
  const { order } = await checkout();
  const notices = (await rpc("admin_commerce_notifications", {
    p_actor_id: admin,
  })) as { unread: number; notifications: { id: string }[] };
  assert.equal(notices.unread, 1);
  const id = notices.notifications[0]!.id;
  await rpc("admin_commerce_notifications", {
    p_actor_id: admin,
    p_ack_id: id,
  });
  assert.equal(
    (
      (await rpc("admin_commerce_notifications", {
        p_actor_id: admin,
        p_ack_id: id,
      })) as { unread: number }
    ).unread,
    0,
  );
  for (let i = 0; i < 4; i++)
    assert.equal(
      await rpc("commerce_rate_limit", {
        p_scope: "test",
        p_key_hash: hash,
        p_limit: 2,
        p_seconds: 600,
      }),
      i < 2,
    );
  assert.ok(order.id);
});
test("checkout validation requires customer, delivery address and explicit reviewed totals", () => {
  const base = {
    ...customer,
    method: "pickup",
    checkout_key: randomUUID(),
    quote_key: "a".repeat(32),
    accept_totals: true,
  };
  assert.equal(checkoutInputSchema.safeParse(base).success, true);
  for (const change of [
    { email: "bad" },
    { full_name: "" },
    { phone: "bad" },
    { method: "delivery" },
    { accept_totals: false },
  ])
    assert.equal(
      checkoutInputSchema.safeParse({ ...base, ...change }).success,
      false,
    );
});

function databaseTransport() {
  return createClient<Database>(
    "https://database.example.invalid",
    "sb_secret_local_test_fixture",
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, init) => {
          const name = new URL(String(input)).pathname.split("/").at(-1)!;
          try {
            return Response.json(
              await rpc(name, JSON.parse(String(init?.body ?? "{}"))),
            );
          } catch (e) {
            return Response.json(
              {
                message: e instanceof Error ? e.message : "Fixture failure",
                code: "P0001",
              },
              { status: 400 },
            );
          }
        },
      },
    },
  );
}
test("signed payment adapter boundary rejects invalid/stale/tampered signatures and verifies amounts in the database", async () => {
  const { order } = await checkout(),
    gateway = new FixtureGateway(randomBytes(32).toString("hex")),
    client = databaseTransport();
  const body = Buffer.from(JSON.stringify(event(order)));
  await assert.rejects(
    applyVerifiedWebhook(gateway, body, new Headers(), client),
    /verification failed/,
  );
  await assert.rejects(
    applyVerifiedWebhook(
      gateway,
      body,
      gateway.sign(body, Math.floor(Date.now() / 1000) - 900),
      client,
    ),
    /verification failed/,
  );
  await assert.rejects(
    applyVerifiedWebhook(
      gateway,
      Buffer.from("tampered"),
      gateway.sign(body),
      client,
    ),
    /verification failed/,
  );
  const wrong = Buffer.from(JSON.stringify(event(order, { amount: "1.00" })));
  await assert.rejects(
    applyVerifiedWebhook(gateway, wrong, gateway.sign(wrong), client),
    /could not be accepted/,
  );
  assert.equal(
    (await db.query("select * from public.payment_events")).rows.length,
    0,
  );
  await applyVerifiedWebhook(gateway, body, gateway.sign(body), client);
  await applyVerifiedWebhook(gateway, body, gateway.sign(body), client);
  assert.equal(
    orderSchema.parse(
      await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
    ).payment_status,
    "paid",
  );
  assert.equal(
    (await db.query("select * from public.invoices")).rows.length,
    1,
  );
});
test("payment initiation leases and stored idempotency keys prevent duplicate external attempts", async () => {
  const { order } = await checkout(),
    gateway = new FixtureGateway("unit-fixture-key"),
    client = databaseTransport();
  await initiatePayment(
    gateway,
    order,
    "https://lohas.example.invalid",
    client,
  );
  await initiatePayment(
    gateway,
    order,
    "https://lohas.example.invalid",
    client,
  );
  assert.equal(gateway.requests.length, 1);
  assert.equal(
    orderSchema.parse(
      await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
    ).payment_status,
    "pending",
  );
  for (const url of [
    "javascript:alert(1)",
    "https://attacker.invalid/pay",
    "http://payments.example.invalid/pay",
    "https://user:password@payments.example.invalid/pay",
  ])
    assert.throws(() => safePaymentRedirect(url, gateway.checkoutOrigins));
});
test("uncertain provider initiation never fabricates failure/payment or creates a new retry key", async () => {
  const { order } = await checkout(),
    gateway = new FixtureGateway("unit-fixture-key", true),
    client = databaseTransport();
  await initiatePayment(
    gateway,
    order,
    "https://lohas.example.invalid",
    client,
  );
  let pending = orderSchema.parse(
    await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(pending.payment_status, "pending");
  assert.equal(pending.payment?.review_required, true);
  assert.equal(pending.invoice, null);
  await db.query(
    "update public.payment_transactions set initiation_lease_until=now()-interval '1 minute' where order_id=$1",
    [order.id],
  );
  await initiatePayment(
    gateway,
    order,
    "https://lohas.example.invalid",
    client,
  );
  assert.equal(gateway.requests.length, 2);
  assert.equal(
    gateway.requests[0]!.idempotencyKey,
    gateway.requests[1]!.idempotencyKey,
  );
  pending = orderSchema.parse(
    await rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.equal(pending.reservation?.status, "active");
});
test("PDF invoices render immutable paid snapshots with Unicode fonts, exact totals and pagination", async () => {
  const { order } = await checkout({
    p_customer: { ...customer, full_name: "ආදර්ශ පාරිභෝගිකයා" },
  });
  await pay(order);
  const snapshot = invoiceSchema.parse(
    await rpc("commerce_invoice", { p_order_id: order.id, p_token_hash: hash }),
  );
  await db.query(
    "update public.products set name='Changed catalogue name',base_price=5000,discounted_price=4500 where id=$1",
    [f.product],
  );
  await db.query(
    "update public.store_settings set default_delivery_fee=999,address='Changed address' where id",
  );
  const unchanged = invoiceSchema.parse(
    await rpc("commerce_invoice", { p_order_id: order.id, p_token_hash: hash }),
  );
  assert.deepEqual(unchanged, snapshot);
  const bytes = await renderInvoice(snapshot);
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getTitle(), `LOHAS invoice ${snapshot.invoice_number}`);
  assert.equal(pdf.getPageCount(), 1);
  await writeFile("artifacts/invoice-validation.pdf", bytes);
  const many = {
    ...snapshot,
    subtotal: "100000.00",
    grand_total: "100000.00",
    order: {
      ...snapshot.order,
      subtotal: "100000.00",
      grand_total: "100000.00",
      items: Array.from({ length: 50 }, () => ({
        ...snapshot.order.items[0]!,
        product_name:
          "A long product name for a multi-page invoice, with colour and size details",
      })),
    },
  };
  assert.ok(
    (await PDFDocument.load(await renderInvoice(many))).getPageCount() > 1,
  );
  await assert.rejects(
    renderInvoice({ ...snapshot, grand_total: "1.00" }),
    /totals do not reconcile/,
  );
  await assert.rejects(
    renderInvoice({ ...snapshot, order: { ...snapshot.order, invoice: null } }),
    /verified paid invoice/,
  );
});
test("authenticated orders require their actual owner; guest capabilities do not bypass account logout", async () => {
  const bag = await mutate("add", { p_user_id: user, p_guest_hash: undefined }),
    q = quoteSchema.parse(
      await rpc("commerce_quote", {
        p_cart_id: bag.id,
        p_user_id: user,
        p_fulfilment: { method: "pickup", district: "" },
      }),
    );
  const order = orderSchema.parse(
    await rpc("commerce_checkout", {
      p_cart_id: bag.id,
      p_user_id: user,
      p_checkout_key: randomUUID(),
      p_expected_quote: q.quote_key,
      p_customer: customer,
      p_fulfilment: { method: "pickup", district: "" },
      p_code: "",
      p_provider: "fixture_gateway",
      p_order_token_hash: hash,
    }),
  );
  assert.equal(
    orderSchema.parse(
      await rpc("commerce_order", { p_order_id: order.id, p_user_id: user }),
    ).id,
    order.id,
  );
  await assert.rejects(
    rpc("commerce_order", { p_order_id: order.id, p_token_hash: hash }),
    /ACCESS_DENIED/,
  );
});
