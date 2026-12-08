import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createPrivilegedClient } from "../src/lib/supabase/admin";
import { getPublicSupabaseEnv } from "../src/lib/env/public";
import { getAppOrigin } from "../src/lib/env/server";
import { contextSchema } from "../src/features/catalogue/contracts";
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
const r = spawnSync(
  cli,
  [
    "db",
    "query",
    `--remote=${ref}`,
    "--file",
    "supabase/validate-store-management.sql",
    "--yes",
    "--output-format",
    "json",
  ],
  { encoding: "utf8", timeout: 60000, maxBuffer: 1024 * 1024 },
);
if (r.status !== 0) {
  console.error(
    (r.stderr + r.stdout)
      .replace(/sb[a-z]?_[A-Za-z0-9_.-]+|eyJ[A-Za-z0-9_.-]+/g, "[REDACTED]")
      .slice(0, 2500),
  );
  throw new Error("Rolled-back management assertions failed.");
}
const result = JSON.parse(r.stdout) as {
  rows?: { store_management_transaction_rolled_back?: boolean }[];
};
check(
  result.rows?.some((v) => v.store_management_transaction_rolled_back === true),
  "actual-installed-management-rpcs-and-rollback",
);
const client = createPrivilegedClient(),
  context = await client.rpc("storefront_context");
check(
  !context.error && contextSchema.safeParse(context.data).success,
  "actual-public-projection-contract",
);
for (const [name, body] of [
  ["admin_homepage_defaults", {p_actor_id:randomUUID(),p_sections:[]}],
  ["admin_store_data", { p_actor_id: randomUUID() }],
  [
    "admin_store_mutation",
    { p_actor_id: randomUUID(), p_kind: "settings", p_payload: {} },
  ],
  [
    "admin_banner_asset",
    {
      p_actor_id: randomUUID(),
      p_banner_id: randomUUID(),
      p_storage_path: "invalid",
    },
  ],
] as const) {
  const response = await fetch(`${env.url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: env.key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = (await response.json()) as { code?: string };
  check(
    [401, 403].includes(response.status) && data.code === "42501",
    `anonymous-execute-denied-${name}`,
  );
}
const fixtures = await client
  .from("promotions")
  .select("id")
  .like("code", "VALIDATE2D_%");
check(
  !fixtures.error && fixtures.data.length === 0,
  "no-management-promotion-fixtures",
);
const sections = await client
  .from("homepage_sections")
  .select("id")
  .like("key", "validate2d-%");
check(
  !sections.error && sections.data.length === 0,
  "no-management-section-fixtures",
);
const privatePath = await fetch(
  `${env.url}/rest/v1/banners?select=storage_path&limit=0`,
  { headers: { apikey: env.key }, signal: AbortSignal.timeout(15000) },
);
check(
  [401, 403].includes(privatePath.status),
  "anonymous-private-banner-column-denied",
);
const bannerMetadata = await fetch(
  `${env.url}/rest/v1/banners?select=id,title&limit=0`,
  { headers: { apikey: env.key }, signal: AbortSignal.timeout(15000) },
);
check(bannerMetadata.ok, "anonymous-public-banner-metadata-remains-readable");
if (origin) {
  for (const route of [
    "/",
    "/offers",
    "/about",
    "/contact",
    "/register",
    "/orders/access",
  ]) {
    const response = await fetch(`${origin}${route}`, {
      signal: AbortSignal.timeout(20000),
    });
    check(response.ok, `production-html-${route}`);
  }
  check(
    (await fetch(`${origin}/account`, { redirect: "manual" })).status === 307,
    "production-account-requires-session",
  );
  check(
    (await fetch(`${origin}/admin/api/store/data`)).status === 401,
    "production-management-api-requires-session",
  );
  const profile = await fetch(`${origin}/account/profile`, {
    method: "POST",
    headers: { origin: getAppOrigin(), "Content-Type": "application/json" },
    body: JSON.stringify({ full_name: "Unauthorized validation", phone: "" }),
  });
  check(profile.status === 401, "production-profile-requires-session");
  const payment = await fetch(`${origin}/api/commerce/configuration`);
  check(
    payment.ok &&
      ((await payment.json()) as { payment_available?: boolean })
        .payment_available === false,
    "production-payment-boundary-still-disabled",
  );
}
console.log(
  JSON.stringify(
    {
      projectRef: ref,
      checks,
      productionHttpTested: !!origin,
      persistentBusinessFixturesCreated: false,
      realAdministratorSessionTested: false,
      realConfirmationEmailTested: false,
    },
    null,
    2,
  ),
);
