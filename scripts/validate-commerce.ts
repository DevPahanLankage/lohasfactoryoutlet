import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { createPrivilegedClient } from "../src/lib/supabase/admin";
import { getPublicSupabaseEnv } from "../src/lib/env/public";
import { getAppOrigin } from "../src/lib/env/server";
import { configurationSchema } from "../src/features/commerce/contracts";

process.loadEnvFile(".env.local");
const [ref, origin] = process.argv.slice(2),
  env = getPublicSupabaseEnv();
if (
  !ref ||
  !/^[a-z]{20}$/.test(ref) ||
  new URL(env.url).hostname !== `${ref}.supabase.co` ||
  (await readFile("supabase/.temp/project-ref", "utf8")).trim() !== ref
)
  throw new Error("Unexpected project target.");
if (
  origin &&
  !["http://127.0.0.1:3100", "http://localhost:3100"].includes(origin)
)
  throw new Error("Use the isolated local production server.");
const checks: string[] = [];
function check(ok: unknown, label: string): asserts ok {
  if (!ok)
    throw new Error(
      `Validation failed: ${label}. Sensitive details suppressed.`,
    );
  checks.push(label);
}
const cli =
  process.platform === "win32"
    ? "node_modules/@supabase/cli-windows-x64/bin/supabase.exe"
    : "node_modules/.bin/supabase";
const sql = spawnSync(
  cli,
  [
    "db",
    "query",
    `--remote=${ref}`,
    "--file",
    "supabase/validate-commerce.sql",
    "--yes",
    "--output-format",
    "json",
  ],
  { encoding: "utf8", timeout: 60000, maxBuffer: 1024 * 1024 },
);
if (sql.status !== 0) {
  console.error(
    (sql.stderr + sql.stdout)
      .replace(/sb[a-z]?_[A-Za-z0-9_.-]+|eyJ[A-Za-z0-9_.-]+/g, "[REDACTED]")
      .slice(0, 3000),
  );
  throw new Error("Rolled-back application-schema assertions failed.");
}
check(
  sql.status === 0,
  "actual-application-schema-commerce-assertions-and-rollback",
);
const admin = createPrivilegedClient(),
  anon = createClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const config = await admin.rpc("commerce_configuration");
check(
  !config.error && configurationSchema.safeParse(config.data).success,
  "real-configuration-contract",
);
const bag = await admin.rpc("commerce_cart", { p_guest_hash: "0".repeat(64) });
check(!bag.error && bag.data === null, "unknown-guest-has-no-cart");
for (const name of [
  "commerce_cart",
  "commerce_configuration",
  "commerce_checkout",
  "commerce_payment_event",
  "admin_commerce_orders",
]) {
  const r = await fetch(`${env.url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: env.key, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(15000),
  });
  check(!r.ok, `anonymous-rpc-denied-${name}`);
}
check(
  !!(await anon.from("orders").select("id").limit(0)).error,
  "anonymous-order-table-denied",
);
const fixtureRows = await admin
  .from("products")
  .select("id")
  .like("slug", "phase2c-%");
check(
  !fixtureRows.error && fixtureRows.data.length === 0,
  "commerce-fixtures-absent",
);
if (origin) {
  for (const path of ["/cart", "/checkout", "/orders/access", "/register"]) {
    const r = await fetch(`${origin}${path}`, {
      signal: AbortSignal.timeout(20000),
    });
    check(r.ok, `production-html-${path}`);
  }
  const r = await fetch(`${origin}/api/commerce/configuration`);
  const c = await r.json();
  check(
    r.ok && c.payment_available === false,
    "production-payment-gate-disabled",
  );
  check(
    r.headers.get("cache-control")?.includes("no-store"),
    "private-response-not-cached",
  );
  const rejected = await fetch(`${origin}/api/commerce/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: getAppOrigin() },
    body: JSON.stringify({
      full_name: "Validation",
      email: "validation@example.invalid",
      phone: "0701581227",
      method: "pickup",
      checkout_key: randomUUID(),
      quote_key: "0".repeat(32),
      accept_totals: true,
    }),
  });
  check(
    rejected.status === 503,
    "production-checkout-fails-closed-before-order-creation",
  );
  const id = randomUUID();
  check(
    (await fetch(`${origin}/orders/${id}/invoice`)).status === 404,
    "production-private-invoice-denied",
  );
  const ret = await fetch(
    `${origin}/payments/return?order=${id}&status=success`,
    { redirect: "manual" },
  );
  check(
    ret.status === 303 || ret.status === 307,
    "production-return-only-redirects",
  );
  check(
    (
      await fetch(`${origin}/payments/webhooks/unconfigured`, {
        method: "POST",
        body: "{}",
      })
    ).status === 404,
    "production-unconfigured-webhook-denied",
  );
  check(
    (await fetch(`${origin}/admin/api/commerce/orders`, { redirect: "manual" }))
      .status === 401,
    "production-admin-api-protected",
  );
}
console.log(
  JSON.stringify(
    {
      projectRef: ref,
      checks,
      providerIntegration: "not configured; no real payment attempted",
      productionHttpTested: !!origin,
    },
    null,
    2,
  ),
);
