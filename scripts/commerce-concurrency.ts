import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdtemp,
  readFile,
  readdir,
  writeFile,
  rm,
  realpath,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, isAbsolute } from "node:path";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";
import { supabaseTestBootstrap } from "./database-harness";

// Independent real Postgres connections via the authenticated CLI. All fixtures
// live in four newly created, unexposed namespaces. No application/Auth/Storage
// business table or sequence is touched. Migration SQL is namespace-substituted,
// not reimplemented. Only those exact, preflight-absent namespaces are removed.
const ref = process.argv[2];
if (
  !ref ||
  !/^[a-z]{20}$/.test(ref) ||
  (await readFile("supabase/.temp/project-ref", "utf8")).trim() !== ref
)
  throw new Error("Supply the explicitly linked project reference.");
const run = randomUUID().replaceAll("-", "").slice(0, 12),
  prefix = `lohas_validation_${run}`;
const schemas = {
  public: `${prefix}_catalogue`,
  private: `${prefix}_private`,
  auth: `${prefix}_auth`,
  storage: `${prefix}_storage`,
};
const names = Object.values(schemas);
assert.ok(
  names.every((n) =>
    /^lohas_validation_[a-f0-9]{12}_(catalogue|private|auth|storage)$/.test(n),
  ),
);
const directory = await mkdtemp(join(tmpdir(), "lohas-concurrency-sql-")),
  runFile = promisify(execFile);
const cli =
  process.platform === "win32"
    ? "node_modules/@supabase/cli-windows-x64/bin/supabase.exe"
    : "node_modules/.bin/supabase";
let counter = 0,
  cleanupAuthorized = false;
async function query(sql: string, readOnly = false) {
  const file = join(directory, `query-${counter++}.sql`);
  await writeFile(file, sql);
  let last: unknown;
  for (let attempt = 0; attempt < (readOnly ? 3 : 1); attempt++) {
    try {
      const { stdout } = await runFile(
        cli,
        [
          "db",
          "query",
          `--remote=${ref}`,
          "--file",
          file,
          ...(readOnly ? ["--read-only"] : ["--yes"]),
          "--output-format",
          "json",
        ],
        { timeout: 90000, maxBuffer: 1024 * 1024 },
      );
      return (JSON.parse(stdout) as { rows: Record<string, unknown>[] }).rows;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
const scope = (sql: string) =>
  sql
    .replace(
      /\b(public|private|auth|storage)\./g,
      (_, n: keyof typeof schemas) => `${schemas[n]}.`,
    )
    .replace(
      /\bschema\s+(public|private|auth|storage)\b/g,
      (_, n: keyof typeof schemas) => `schema ${schemas[n]}`,
    )
    .replace(
      /'(public|private|auth|storage)'/g,
      (_, n: keyof typeof schemas) => `'${schemas[n]}'`,
    );
const pub = schemas.public,
  priv = schemas.private;
const hash = () => createHash("sha256").update(randomBytes(32)).digest("hex");
const product = randomUUID(),
  colour = randomUUID(),
  sizeIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()],
  variants = sizeIds.map(() => randomUUID());
const carts = Array.from({ length: 5 }, () => ({
  id: randomUUID(),
  hash: hash(),
  key: randomUUID(),
}));
const customer = `'{"full_name":"Concurrency fixture","email":"fixture@example.invalid","phone":"0701581227"}'::jsonb`;
const wrapper = `${prefix}_rpc`;
process.loadEnvFile(".env.local");
const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SECRET_KEY;
if (projectUrl !== `https://${ref}.supabase.co` || !key)
  throw new Error("Unexpected project configuration; values suppressed.");
async function rest(
  action: string,
  event: unknown = null,
  payloadHash: string | null = null,
) {
  const response = await fetch(`${projectUrl}/rest/v1/rpc/${wrapper}`, {
    method: "POST",
    headers: {
      apikey: key!,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_action: action,
      p_event: event,
      p_hash: payloadHash,
    }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      `Isolated RPC failed (${response.status}, ${data.code ?? "unknown"}).`,
    );
  return data as Record<string, unknown>;
}
function place(bag: (typeof carts)[number]) {
  return `select ${pub}.commerce_checkout(p_cart_id=>'${bag.id}',p_checkout_key=>'${bag.key}',
 p_expected_quote=>(${pub}.commerce_quote(p_cart_id=>'${bag.id}',p_fulfilment=>'{"method":"pickup","district":""}',p_guest_hash=>'${bag.hash}')->>'quote_key'),
 p_customer=>${customer},p_fulfilment=>'{"method":"pickup","district":""}',p_code=>'',p_provider=>'fixture_gateway',p_order_token_hash=>'${bag.hash}',p_guest_hash=>'${bag.hash}') as result`;
}
async function observe(name: string, kind: string) {
  for (let i = 0; i < 5; i++) {
    const rows = await query(
      `select pid,wait_event_type,wait_event from pg_stat_activity where application_name='${name}'`,
      true,
    );
    if (rows.some((r) => r.wait_event_type === kind || r.wait_event === kind))
      return rows[0]!;
  }
  throw new Error(`Expected independent connection ${kind} was not observed.`);
}
try {
  const initial = await query(
    `select nspname from pg_namespace where nspname in (${names.map((n) => `'${n}'`).join(",")}) union all select proname from pg_proc where proname='${wrapper}'`,
    true,
  );
  assert.equal(initial.length, 0);
  cleanupAuthorized = true;
  const bootstrap = scope(
    supabaseTestBootstrap.replace(
      /create role (anon|authenticated|service_role)[^;]*;/g,
      "",
    ),
  );
  await query(
    `create schema ${pub};\n${bootstrap}\nselect true as bootstrap_ready;`,
  );
  for (const file of (await readdir("supabase/migrations"))
    .filter((n) => n.endsWith(".sql"))
    .sort())
    await query(
      scope(await readFile(join("supabase/migrations", file), "utf8")) +
        "\nselect true as migration_ready;",
    );
  const seed = `insert into ${pub}.products(id,name,slug,status,base_price) values('${product}','Concurrency fixture','concurrency-fixture','active',1000);
 insert into ${pub}.product_colours(id,product_id,name) values('${colour}','${product}','Black');
 ${sizeIds.map((id, i) => `insert into ${pub}.sizes(id,name) values('${id}','Size ${i}');insert into ${pub}.product_variants(id,product_id,colour_id,size_id,sku,is_active) values('${variants[i]}','${product}','${colour}','${id}','FIXTURE-${i}',true);insert into ${pub}.inventory(variant_id,stock_on_hand) values('${variants[i]}',${i === 0 ? 1 : 2});`).join("\n")}
 ${carts.map((b) => `insert into ${pub}.carts(id,guest_token_hash) values('${b.id}','${b.hash}');`).join("\n")}
 ${carts
   .slice(0, 2)
   .map(
     (b) =>
       `insert into ${pub}.cart_items(cart_id,variant_id,quantity,observed_unit_price) values('${b.id}','${variants[0]}',1,1000);`,
   )
   .join("\n")}
 ${carts
   .slice(2, 4)
   .map(
     (b) =>
       `insert into ${pub}.cart_items(cart_id,variant_id,quantity,observed_unit_price) values('${b.id}','${variants[1]}',1,1000),('${b.id}','${variants[2]}',1,1000);`,
   )
   .join("\n")}
 insert into ${pub}.cart_items(cart_id,variant_id,quantity,observed_unit_price) values('${carts[4]!.id}','${variants[3]}',1,1000),('${carts[4]!.id}','${variants[1]}',1,1000);select true as seeded;`;
  await query(seed);
  const aName = `${prefix}_a`,
    bName = `${prefix}_b`;
  const expression = (index: number) =>
    place(carts[index]!)
      .replace(/^select /, "")
      .replace(/ as result$/, "");
  await query(`create function public.${wrapper}(p_action text,p_event jsonb default null,p_hash text default null) returns jsonb language plpgsql security invoker set search_path='' as $$ declare result jsonb; begin
 if p_action='ping' then return jsonb_build_object('ready',true); end if;
 if p_action='a' then perform set_config('application_name','${aName}',true);result:=${expression(0)};perform pg_sleep(6);return jsonb_build_object('id',result->>'id','pid',pg_backend_pid());end if;
 if p_action='b' then perform set_config('application_name','${bName}',true);result:=${expression(1)};return result;end if;
 if p_action='multi2' then return ${expression(2)};end if;if p_action='multi3' then return ${expression(3)};end if;
 if p_action='pay' then return ${pub}.commerce_payment_event(p_event,p_hash);end if;raise exception 'INVALID_TEST_ACTION';end $$;
 revoke all on function public.${wrapper}(text,jsonb,text) from public,anon,authenticated;grant execute on function public.${wrapper}(text,jsonb,text) to service_role;notify pgrst,'reload schema';select true as ready;`);
  let ready = false;
  for (let i = 0; i < 12; i++) {
    try {
      await rest("ping");
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  assert.ok(ready, "Temporary service-only RPC schema cache ready");
  const aSettled = rest("a").then(
    (row) => ({ ok: true as const, rows: [row] }),
    () => ({ ok: false as const, rows: [] }),
  );
  const aObservation = await observe(aName, "PgSleep");
  const bSettled = rest("b").then(
    () => ({ ok: true }),
    () => ({ ok: false }),
  );
  const bObservation = await observe(bName, "Lock");
  assert.notEqual(aObservation.pid, bObservation.pid);
  const first = await aSettled,
    second = await bSettled;
  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  const winner = first.rows[0]!.id as string;
  const retried = await query(`${place(carts[0]!)};`);
  assert.equal((retried[0]!.result as { id: string }).id, winner);
  const single = await query(
    `select count(*)::integer as holds from ${pub}.stock_reservations;`,
    true,
  );
  assert.equal(single[0]!.holds, 1);
  const event = {
    provider: "fixture_gateway",
    eventId: randomUUID(),
    providerReference: `fixture-${winner}`,
    orderId: winner,
    amount: "1000.00",
    currency: "LKR",
    status: "succeeded",
  };
  const body = JSON.stringify(event),
    digest = createHash("sha256").update(body).digest("hex");
  await Promise.all([0, 1].map(() => rest("pay", event, digest)));
  const captured = await query(
    `select (select stock_on_hand from ${pub}.inventory where variant_id='${variants[0]}') as stock,(select count(*)::integer from ${pub}.invoices) as invoices,(select count(*)::integer from ${pub}.orders) as orders;`,
    true,
  );
  assert.deepEqual(captured[0], { stock: 0, invoices: 1, orders: 1 });
  // Two independent two-variant checkouts, using shared inventory in the same
  // UUID lock order. Both can reserve one of each when there are two each.
  await Promise.all([rest("multi2"), rest("multi3")]);
  const multiOrders = await query(
    `select id::text from ${pub}.orders where checkout_key in ('${carts[2]!.key}','${carts[3]!.key}') order by id;`,
    true,
  );
  await Promise.all(
    multiOrders.map((row) => {
      const capturedEvent = {
        provider: "fixture_gateway",
        eventId: randomUUID(),
        providerReference: `fixture-${row.id}`,
        orderId: row.id,
        amount: "2000.00",
        currency: "LKR",
        status: "succeeded",
      };
      return rest(
        "pay",
        capturedEvent,
        createHash("sha256")
          .update(JSON.stringify(capturedEvent))
          .digest("hex"),
      );
    }),
  );
  const invoices = await query(
    `select count(*)::integer as total,count(distinct invoice_number)::integer as unique_numbers from ${pub}.invoices;`,
    true,
  );
  assert.equal(invoices[0]!.total, 3);
  assert.equal(invoices[0]!.unique_numbers, 3);
  const before = await query(
    `select count(*)::integer as holds from ${pub}.stock_reservations;`,
    true,
  );
  assert.equal(before[0]!.holds, 3);
  let partialFailed = false;
  try {
    await query(
      `select ${pub}.reserve_stock('${carts[4]!.id}','${carts[4]!.key}');`,
    );
  } catch {
    partialFailed = true;
  }
  assert.ok(partialFailed);
  const after = await query(
    `select (select count(*)::integer from ${pub}.stock_reservations) as holds,
 (select count(*)::integer from ${pub}.stock_reservation_items where variant_id='${variants[3]}') as partial_items,
 (select min(stock_on_hand) from ${pub}.inventory) as minimum_stock;`,
    true,
  );
  assert.equal(after[0]!.holds, 3);
  assert.equal(after[0]!.partial_items, 0);
  assert.equal(after[0]!.minimum_stock, 0);
  const allocations = await Promise.all(
    [0, 1, 2].map(() =>
      query(
        `select nextval('${priv}.order_number_seq')::text as number,pg_backend_pid() as pid;`,
      ),
    ),
  );
  assert.equal(new Set(allocations.map((x) => x[0]!.number)).size, 3);
  console.log(
    JSON.stringify(
      {
        projectRef: ref,
        isolation:
          "migration SQL in newly created unexposed validation schemas",
        independentBackendPids: [aObservation.pid, bObservation.pid],
        actualInventoryLockWait: true,
        finalUnit: {
          successfulReservations: 1,
          otherAttempt: "rejected",
          stockAfterVerifiedCapture: 0,
          duplicateHolds: 0,
        },
        retries: {
          sameOrder: true,
          duplicatePayment: "one stock decrement and one invoice",
        },
        multiVariant: {
          twoConcurrentCheckouts:
            "both atomic successes and concurrent verified captures",
          insufficientStock: "no partial reservation items",
        },
        uniqueConcurrentOrderNumbers: true,
        uniqueInvoicesAfterConcurrentCaptures: 3,
      },
      null,
      2,
    ),
  );
} finally {
  if (cleanupAuthorized) {
    await query(
      `drop function if exists public.${wrapper}(text,jsonb,text);drop schema if exists ${names.join(",")} cascade;notify pgrst,'reload schema';select true as validation_namespaces_removed;`,
    );
    const remaining = await query(
      `select nspname from pg_namespace where nspname in (${names.map((n) => `'${n}'`).join(",")})`,
      true,
    );
    assert.equal(remaining.length, 0);
    console.log(
      "Verified removal of all four validation namespaces; live business tables were untouched.",
    );
  }
  const parent = await realpath(tmpdir()),
    target = await realpath(directory),
    child = relative(parent, target);
  if (
    child.startsWith("..") ||
    isAbsolute(child) ||
    !child.startsWith("lohas-concurrency-sql-")
  )
    throw new Error("Unsafe temporary SQL cleanup target.");
  await rm(target, { recursive: true });
}
