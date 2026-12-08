import { createServer } from "node:http";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { createTestDatabase } from "./database-harness";
import { seedStorefrontTestData } from "./storefront-test-data";
import sharp from "sharp";

// Isolated local browser fixture: never reads .env.local or calls the real project.
const db = await createTestDatabase();
export const fixtureAdmin = "11111111-1111-4111-8111-111111111111";
const fixtureCustomer = "22222222-2222-4222-8222-222222222222";
await db.query(
  "insert into auth.users(id,email) values($1,'admin@example.test'),($2,'customer@example.test')",
  [fixtureAdmin, fixtureCustomer],
);
await db.query("insert into private.admin_users(user_id) values($1)", [
  fixtureAdmin,
]);
const objects = new Map<string, Buffer>();
let databaseTail = Promise.resolve();
async function serialized<T>(work: () => Promise<T>) {
  const previous = databaseTail;
  let release!: () => void;
  databaseTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}
let storefrontFixture: Awaited<
  ReturnType<typeof seedStorefrontTestData>
> | null = null;
const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1:54329");
  const answer = (status: number, value: unknown) => {
    response.writeHead(status, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    response.end(JSON.stringify(value));
  };
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const bytes = Buffer.concat(chunks);
    if (url.pathname === "/fixture/commerce/price" && storefrontFixture) {
      await serialized(async () => {
        await db.query(
          "update public.products set discounted_price=1800 where id=$1",
          [storefrontFixture!.product],
        );
      });
      answer(200, { updated: true });
      return;
    }
    if (url.pathname === "/fixture/commerce/assert") {
      await databaseTail;
      const result = await db.query(
        "select (select count(*)::integer from public.orders) as orders,(select count(*)::integer from public.stock_reservations) as reservations,(select count(*)::integer from public.invoices) as invoices",
      );
      answer(200, result.rows[0]);
      return;
    }
    if (url.pathname === "/fixture/commerce/order" && storefrontFixture) {
      const options = JSON.parse(bytes.toString() || "{}") as {
        paid?: boolean;
        account?: boolean;
        other?: boolean;
      };
      const result = await serialized(async () => {
        const accountUser = options.account
          ? options.other
            ? fixtureAdmin
            : fixtureCustomer
          : null;
        const code = randomBytes(32).toString("base64url"),
          hash = createHash("sha256").update(code).digest("hex");
        const bag = (
          await db.query<{ data: { cart: { id: string } } }>(
            "select public.commerce_mutate_cart(p_new_guest_hash=>$1,p_action=>'add',p_guest_hash=>$1,p_variant_id=>$2,p_user_id=>$3) as data",
            [hash, storefrontFixture!.variants[0]!, accountUser],
          )
        ).rows[0]!.data.cart;
        const quote = (
          await db.query<{ data: { quote_key: string } }>(
            'select public.commerce_quote(p_cart_id=>$1,p_fulfilment=>\'{"method":"pickup","district":""}\',p_guest_hash=>$2,p_user_id=>$3) as data',
            [bag.id, hash, accountUser],
          )
        ).rows[0]!.data;
        const order = (
          await db.query<{
            data: { id: string; grand_total: string; order_number: string };
          }>(
            'select public.commerce_checkout(p_cart_id=>$1,p_checkout_key=>$2,p_expected_quote=>$3,p_customer=>\'{"full_name":"Checkout fixture customer","email":"fixture@example.test","phone":"0701581227"}\',p_fulfilment=>\'{"method":"pickup","district":""}\',p_code=>\'\',p_provider=>\'fixture_gateway\',p_order_token_hash=>$4,p_guest_hash=>$4,p_user_id=>$5) as data',
            [bag.id, randomUUID(), quote.quote_key, hash, accountUser],
          )
        ).rows[0]!.data;
        if (options.paid) {
          const event = JSON.stringify({
            provider: "fixture_gateway",
            eventId: randomUUID(),
            providerReference: `fixture-${order.id}`,
            orderId: order.id,
            amount: order.grand_total,
            currency: "LKR",
            status: "succeeded",
          });
          await db.query("select public.commerce_payment_event($1,$2)", [
            event,
            createHash("sha256").update(event).digest("hex"),
          ]);
        }
        return { id: order.id, code, order_number: order.order_number };
      });
      answer(200, result);
      return;
    }
    if (url.pathname === "/fixture/storefront" && request.method === "POST") {
      await db.exec(
        "begin; update public.categories set is_active=false,slug='retained-'||id; update public.brands set is_active=false,slug='retained-'||id; update public.sizes set name='retained-'||id;",
      );
      storefrontFixture = await seedStorefrontTestData(db);
      for (const [index, image] of storefrontFixture.images.entries()) {
        const product =
          index === 3 ? storefrontFixture.draft : storefrontFixture.product;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800"><rect width="640" height="800" fill="#e5dfd4"/><path d="M210 150 115 220 155 330 205 305 205 650 435 650 435 305 485 330 525 220 430 150 370 130Q320 200 270 130Z" fill="${index === 1 ? "#faf7ed" : "#353c35"}"/><path d="M270 130 320 195 370 130" fill="none" stroke="#9c9587" stroke-width="4"/></svg>`;
        objects.set(
          `${product}/${image.id}.webp`,
          await sharp(Buffer.from(svg)).webp().toBuffer(),
        );
      }
      objects.set(
        `${storefrontFixture.product}/banner.webp`,
        await sharp({
          create: {
            width: 600,
            height: 300,
            channels: 3,
            background: "#cfc4b3",
          },
        })
          .webp()
          .toBuffer(),
      );
      answer(200, storefrontFixture);
      return;
    }
    if (
      url.pathname === "/fixture/storefront/clear" &&
      request.method === "POST"
    ) {
      await databaseTail;
      await db.exec("rollback");
      objects.clear();
      storefrontFixture = null;
      answer(200, { cleared: true });
      return;
    }
    if (url.pathname === "/fixture/storefront/stock" && storefrontFixture) {
      await db.query(
        "update public.inventory set stock_on_hand=0 where variant_id=$1",
        [storefrontFixture.variants[0]!],
      );
      answer(200, { updated: true });
      return;
    }
    if (url.pathname === "/fixture/storefront/unpublish" && storefrontFixture) {
      await db.query("update public.products set status='draft' where id=$1", [
        storefrontFixture.product,
      ]);
      answer(200, { updated: true });
      return;
    }
    const token = request.headers.authorization?.slice(7) ?? "";
    let actor = fixtureAdmin;
    try {
      const claims: unknown = JSON.parse(
        Buffer.from(token.split(".")[1] ?? "", "base64url").toString(),
      );
      if (
        typeof claims === "object" &&
        claims !== null &&
        "sub" in claims &&
        claims.sub === fixtureCustomer
      )
        actor = fixtureCustomer;
    } catch {
      /* Fixture secret requests have no JWT. */
    }
    if (url.pathname === "/auth/v1/user") {
      answer(200, {
        id: actor,
        aud: "authenticated",
        role: "authenticated",
        email:
          actor === fixtureAdmin
            ? "admin@example.test"
            : "customer@example.test",
        app_metadata: { provider: "email" },
        user_metadata: {},
        created_at: new Date().toISOString(),
      });
      return;
    }
    if (url.pathname === "/auth/v1/logout") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (url.pathname === "/rest/v1/rpc/is_admin") {
      answer(200, actor === fixtureAdmin);
      return;
    }
    if (url.pathname === "/auth/v1/signup") {
      const body = JSON.parse(bytes.toString()) as {
        email: string;
        data?: unknown;
      };
      const id = randomUUID();
      await serialized(() =>
        db.query("insert into auth.users(id,email) values($1,$2)", [
          id,
          body.email,
        ]),
      );
      answer(200, {
        id,
        email: body.email,
        aud: "authenticated",
        role: "authenticated",
        user_metadata: body.data ?? {},
        identities: [],
        created_at: new Date().toISOString(),
      });
      return;
    }
    if (url.pathname === "/auth/v1/token") {
      const body = JSON.parse(bytes.toString()) as {
        email: string;
        password: string;
      };
      if (
        !["customer@example.test", "admin@example.test"].includes(body.email) ||
        body.password !== "fixture-password-long"
      ) {
        answer(400, {
          error: "invalid_grant",
          error_description: "Invalid fixture credentials",
        });
        return;
      }
      const id = body.email.startsWith("admin")
        ? fixtureAdmin
        : fixtureCustomer;
      const jwt = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub: id, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.fixture`;
      answer(200, {
        access_token: jwt,
        token_type: "bearer",
        refresh_token: "fixture",
        expires_in: 3600,
        user: {
          id,
          email: body.email,
          aud: "authenticated",
          role: "authenticated",
          user_metadata: {},
        },
      });
      return;
    }
    if (
      url.pathname === "/rest/v1/customer_profiles" ||
      url.pathname === "/rest/v1/orders"
    ) {
      await serialized(async () => {
        await db.exec("savepoint account_fixture;set role authenticated");
        await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
          actor,
        ]);
        try {
          const filter =
            url.searchParams.get("user_id")?.replace(/^eq\./, "") ?? actor;
          if (request.method === "POST") {
            const p = JSON.parse(bytes.toString()) as {
              user_id: string;
              full_name: string;
              phone: string | null;
            };
            await db.query(
              "insert into public.customer_profiles(user_id,full_name,phone) values($1,$2,$3) on conflict(user_id) do update set full_name=excluded.full_name,phone=excluded.phone",
              [p.user_id, p.full_name, p.phone],
            );
            answer(201, {});
          } else if (url.pathname.endsWith("customer_profiles")) {
            const r = await db.query(
              "select full_name,phone from public.customer_profiles where user_id=$1",
              [filter],
            );
            answer(200, r.rows[0] ?? null);
          } else {
            const r = await db.query(
              "select id,order_number,order_status,payment_status,placed_at,grand_total::text from public.orders where user_id=$1 order by placed_at desc,id limit $2 offset $3",
              [
                filter,
                Number(url.searchParams.get("limit") ?? 12),
                Number(url.searchParams.get("offset") ?? 0),
              ],
            );
            const count = await db.query<{ count: number }>(
              "select count(*)::integer from public.orders where user_id=$1",
              [filter],
            );
            response.writeHead(200, {
              "Content-Type": "application/json",
              "Content-Range": `0-${Math.max(0, r.rows.length - 1)}/${count.rows[0]!.count}`,
            });
            response.end(JSON.stringify(r.rows));
          }
          await db.exec("reset role;release savepoint account_fixture");
        } catch (e) {
          await db.exec(
            "rollback to savepoint account_fixture;reset role;release savepoint account_fixture",
          );
          throw e;
        }
      });
      return;
    }
    if (url.pathname === "/rest/v1/banners") {
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      const r = await serialized(() =>
        db.query("select storage_path from public.banners where id=$1", [id]),
      );
      answer(200, r.rows[0] ?? null);
      return;
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.split("/").at(-1)!;
      const metadata = await db.query<{ names: string[] }>(
        "select proargnames as names from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1",
        [name],
      );
      const names = metadata.rows[0]?.names ?? [];
      if (!metadata.rows[0]) {
        answer(404, { code: "PGRST202" });
        return;
      }
      const args: Record<string, unknown> = JSON.parse(
        bytes.toString() || "{}",
      );
      const supplied = names.filter((n) => Object.hasOwn(args, n));
      const sql = `select public.${name}(${supplied.map((n, i) => `${n} => $${i + 1}`).join(",")}) as result`;
      const params = supplied.map((n) =>
        typeof args[n] === "object" && args[n] !== null
          ? JSON.stringify(args[n])
          : args[n],
      );
      await serialized(async () => {
        const transaction = !!storefrontFixture;
        if (transaction) await db.exec("savepoint fixture_rpc");
        await db.exec("set role service_role");
        try {
          const result = await db.query<{ result: unknown }>(sql, params);
          await db.exec("reset role");
          if (transaction) await db.exec("release savepoint fixture_rpc");
          answer(200, result.rows[0]?.result ?? null);
        } catch (e) {
          if (transaction)
            await db.exec(
              "rollback to savepoint fixture_rpc;release savepoint fixture_rpc",
            );
          await db.exec("reset role");
          throw e;
        }
      });
      return;
    }
    if (
      url.pathname === "/rest/v1/products" ||
      url.pathname === "/rest/v1/product_colours"
    ) {
      const table = url.pathname.endsWith("product_colours")
        ? "product_colours"
        : "products";
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      const product = url.searchParams.get("product_id")?.replace(/^eq\./, "");
      const result = await db.query(
        `select id from public.${table} where id=$1${product ? " and product_id=$2" : ""}`,
        product ? [id, product] : [id],
      );
      const single = request.headers.accept?.includes("object");
      answer(200, single ? (result.rows[0] ?? null) : result.rows);
      return;
    }
    if (
      url.pathname.startsWith("/storage/v1/object/sign/catalogue") &&
      request.method === "POST"
    ) {
      if (actor === fixtureCustomer) {
        answer(403, { error: "Forbidden" });
        return;
      }
      const body: { paths?: string[] } = JSON.parse(bytes.toString() || "{}");
      if (body.paths)
        answer(
          200,
          body.paths.map((path) => ({
            path,
            signedURL: `/object/sign/catalogue/${path}?token=fixture`,
          })),
        );
      else
        answer(200, {
          signedURL: `/object/sign/catalogue/${url.pathname.split("catalogue/")[1]}?token=fixture`,
        });
      return;
    }
    if (
      url.pathname.startsWith("/storage/v1/object/catalogue/") &&
      request.method === "POST"
    ) {
      const path = decodeURIComponent(url.pathname.split("/catalogue/")[1]!);
      objects.set(path, bytes);
      answer(200, { Key: `catalogue/${path}`, Id: randomUUID() });
      return;
    }
    if (
      url.pathname === "/storage/v1/object/catalogue" &&
      request.method === "DELETE"
    ) {
      const body: { prefixes?: string[] } = JSON.parse(bytes.toString());
      (body.prefixes ?? []).forEach((path) => objects.delete(path));
      answer(200, []);
      return;
    }
    if (
      (url.pathname.startsWith("/storage/v1/object/sign/catalogue/") ||
        url.pathname.startsWith(
          "/storage/v1/object/authenticated/catalogue/",
        )) &&
      request.method === "GET"
    ) {
      const file = objects.get(
        decodeURIComponent(url.pathname.split("/catalogue/")[1]!),
      );
      if (!file) {
        answer(404, { error: "Missing fixture" });
        return;
      }
      response.writeHead(200, { "Content-Type": "image/webp" });
      response.end(file);
      return;
    }
    if (url.pathname === "/fixture/assert") {
      const state = await db.query<{ products: number; jobs: number }>(
        "select (select count(*)::integer from public.products) as products,(select count(*)::integer from private.storage_cleanup_jobs) as jobs",
      );
      answer(200, { ...state.rows[0], objects: objects.size });
      return;
    }
    answer(404, { error: "Unknown fixture endpoint" });
  } catch (error) {
    const e = error as { code?: string; message?: string };
    answer(e.code === "42501" ? 403 : 400, {
      code: e.code ?? "FIXTURE",
      message: e.message ?? "Fixture request failed",
    });
  }
});
server.listen(54329, "127.0.0.1", () =>
  console.log("Isolated admin browser fixture listening on 54329."),
);
// Keep a clean shutdown path; all records are in memory only.
process.on("SIGTERM", () => {
  server.close();
  void db.close();
});
