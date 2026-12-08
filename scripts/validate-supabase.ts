import { randomBytes, randomUUID } from "node:crypto";
import { readFile, writeFile, mkdtemp, rm, realpath } from "node:fs/promises";
import { join, relative, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { createChunks } from "@supabase/ssr";
import { getPublicSupabaseEnv } from "../src/lib/env/public";
import { createPrivilegedClient } from "../src/lib/supabase/admin";
import { getAppOrigin } from "../src/lib/env/server";

process.loadEnvFile(".env.local");
const ref = process.argv[2];
const appOrigin = process.argv[3]?.startsWith("--")
  ? undefined
  : process.argv[3];
if (!ref || !/^[a-z]{20}$/.test(ref))
  throw new Error("Supply the expected project reference.");
const env = getPublicSupabaseEnv();
if (
  new URL(env.url).hostname !== `${ref}.supabase.co` ||
  (await readFile("supabase/.temp/project-ref", "utf8")).trim() !== ref
)
  throw new Error("Unexpected project target.");
if (
  appOrigin &&
  !["http://127.0.0.1:3100", "http://localhost:3100"].includes(appOrigin)
)
  throw new Error("Only the isolated local validation server is supported.");
const run = randomUUID();
const admin = createPrivilegedClient();
const client = () =>
  createClient(env.url, env.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
const anonymous = client();
const customer = client();
const otherCustomer = client();
const users: { id: string; email: string; password: string }[] = [];
const uploaded: { bucket: string; path: string }[] = [];
const passed: string[] = [];
const cookieJar = new Map<string, string>();
const temporary = await mkdtemp(join(tmpdir(), "lohas-integration-"));
const cli =
  process.platform === "win32"
    ? "node_modules/@supabase/cli-windows-x64/bin/supabase.exe"
    : "node_modules/.bin/supabase";

function check(condition: unknown, name: string): asserts condition {
  if (!condition)
    throw new Error(
      `Validation failed: ${name}; sensitive details suppressed.`,
    );
  passed.push(name);
}
async function request(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  if (cookieJar.size)
    headers.set(
      "cookie",
      [...cookieJar].map(([name, value]) => `${name}=${value}`).join("; "),
    );
  const response = await fetch(`${appOrigin}${path}`, {
    ...options,
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
  for (const header of response.headers.getSetCookie()) {
    const separator = header.indexOf("=");
    const name = header.slice(0, separator),
      value = header.slice(separator + 1).split(";")[0]!;
    if (/max-age=0(?:;|$)/i.test(header)) cookieJar.delete(name);
    else cookieJar.set(name, value);
  }
  return response;
}
function decode(value: string) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
function formFromHtml(html: string) {
  const data = new FormData();
  for (const match of html.matchAll(/<input\b[^>]*>/g)) {
    const attributes = Object.fromEntries(
      [...match[0].matchAll(/([\w$:-]+)="([^"]*)"/g)].map((attribute) => [
        attribute[1]!,
        decode(attribute[2]!),
      ]),
    );
    if (attributes.type === "hidden" && attributes.name)
      data.append(attributes.name, attributes.value ?? "");
  }
  if (![...data.keys()].some((name) => name.startsWith("$ACTION_")))
    throw new Error("No server action found in form.");
  return data;
}

try {
  // Precondition: expected schema and private buckets must already be installed.
  const probe = await admin.from("orders").select("id").limit(0);
  check(!probe.error, "application-schema-present");
  for (let i = 0; i < 2; i++) {
    const email = `lohas-phase15-${i}-${run}@example.invalid`;
    const password = `${randomBytes(32).toString("base64url")}aA1!`;
    const result = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { validation_run: run },
    });
    if (result.error)
      console.error(
        JSON.stringify({
          check: "temporary-auth-user",
          code: result.error.code,
          status: result.error.status,
        }),
      );
    check(!result.error && result.data.user, "temporary-customer-created");
    users.push({ id: result.data.user.id, email, password });
    await writeFile(
      "supabase/.temp/validation-users.json",
      JSON.stringify({ run, userIds: users.map((u) => u.id) }),
    );
  }
  const signIn = await customer.auth.signInWithPassword({
    email: users[0]!.email,
    password: users[0]!.password,
  });
  check(!signIn.error && signIn.data.session, "live-password-sign-in");
  const originalRefreshToken = signIn.data.session.refresh_token;
  const refresh = await customer.auth.refreshSession();
  check(!refresh.error && refresh.data.session, "live-session-refresh");
  // Access-token JWTs issued in the same second may legitimately be identical.
  check(
    refresh.data.session.refresh_token !== originalRefreshToken,
    "refresh-token-rotated",
  );
  const verify = await customer.auth.getUser();
  check(
    !verify.error && verify.data.user?.id === users[0]!.id,
    "server-verified-user",
  );
  const role = await customer.rpc("is_admin");
  check(!role.error && role.data === false, "customer-not-administrator");
  const spoof = await customer.auth.updateUser({
    data: { role: "admin", is_admin: true },
  });
  check(
    !spoof.error && (await customer.rpc("is_admin")).data === false,
    "user-metadata-cannot-grant-admin",
  );
  const anonymousOrders = await anonymous.from("orders").select("id").limit(0);
  check(
    anonymousOrders.status === 401 || anonymousOrders.status === 403,
    "anonymous-order-read-denied",
  );
  const customerReserve = await customer.rpc("reserve_stock", {
    p_cart_id: randomUUID(),
    p_idempotency_key: randomUUID(),
  });
  check(
    customerReserve.status === 401 || customerReserve.status === 403,
    "customer-stock-rpc-denied",
  );

  // Actual Data API ownership checks, with both rows removed before SQL fixtures.
  const secondSignIn = await otherCustomer.auth.signInWithPassword({
    email: users[1]!.email,
    password: users[1]!.password,
  });
  check(!secondSignIn.error, "second-customer-sign-in");
  check(
    !(
      await customer
        .from("customer_profiles")
        .insert({ user_id: users[0]!.id, full_name: "Isolated validation A" })
    ).error,
    "customer-profile-self-insert",
  );
  check(
    !(
      await otherCustomer
        .from("customer_profiles")
        .insert({ user_id: users[1]!.id, full_name: "Isolated validation B" })
    ).error,
    "second-customer-profile-self-insert",
  );
  const crossProfile = await customer
    .from("customer_profiles")
    .select("user_id")
    .eq("user_id", users[1]!.id);
  check(
    !crossProfile.error && crossProfile.data.length === 0,
    "data-api-hides-other-customer-profile",
  );
  check(
    !!(
      await customer
        .from("customer_profiles")
        .update({ user_id: users[1]!.id })
        .eq("user_id", users[0]!.id)
    ).error,
    "data-api-owner-reassignment-denied",
  );
  check(
    !(
      await admin
        .from("customer_profiles")
        .delete()
        .in(
          "user_id",
          users.map((u) => u.id),
        )
    ).error,
    "isolated-profile-probes-removed",
  );

  const sqlPath = process.argv.includes("--catalogue")
    ? "supabase/validate-admin-catalogue.sql"
    : "supabase/validate-integration.sql";
  const sql = (await readFile(sqlPath, "utf8"))
    .replaceAll("__USER_A__", users[0]!.id)
    .replaceAll("__USER_B__", users[1]!.id);
  const sqlFile = join(temporary, "transaction.sql");
  await writeFile(sqlFile, sql);
  const execution = spawnSync(
    cli,
    [
      "db",
      "query",
      `--remote=${ref}`,
      "--file",
      sqlFile,
      "--yes",
      "--output-format",
      "json",
    ],
    { encoding: "utf8", timeout: 60000, maxBuffer: 2 * 1024 * 1024 },
  );
  if (execution.status !== 0) {
    // SQL contains only fixture IDs and static assertions, never credentials.
    console.error(
      (execution.stderr + execution.stdout)
        .replace(/sb[a-z]?_[A-Za-z0-9_.-]+|eyJ[A-Za-z0-9_.-]+/g, "[REDACTED]")
        .slice(0, 4000),
    );
    throw new Error("Rolled-back SQL integration assertions failed.");
  }
  const result: unknown = JSON.parse(execution.stdout);
  check(
    typeof result === "object" &&
      result !== null &&
      "rows" in result &&
      Array.isArray(result.rows) &&
      result.rows.some(
        (row: unknown) =>
          typeof row === "object" &&
          row !== null &&
          "transaction_checks_passed" in row &&
          row.transaction_checks_passed === true,
      ),
    "remote-rls-stock-snapshot-transaction-rolled-back",
  );
  const profiles = await customer
    .from("customer_profiles")
    .select("user_id")
    .eq("user_id", users[0]!.id);
  check(
    !profiles.error && profiles.data.length === 0,
    "database-fixtures-not-persisted",
  );

  // Independent overlapping PostgreSQL requests; only sequence gaps persist.
  const execute = promisify(execFile);
  const numberSql =
    "select pg_backend_pid() as backend, nextval('private.order_number_seq')::text as allocated, pg_sleep(1)";
  const allocations = await Promise.all(
    [0, 1].map(async () => {
      const response = await execute(
        cli,
        [
          "db",
          "query",
          `--remote=${ref}`,
          "--yes",
          "--output-format",
          "json",
          numberSql,
        ],
        { timeout: 60000 },
      );
      const parsed: unknown = JSON.parse(response.stdout);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        !("rows" in parsed) ||
        !Array.isArray(parsed.rows)
      )
        throw new Error("Unexpected allocation response.");
      const row: unknown = parsed.rows[0];
      if (
        typeof row !== "object" ||
        row === null ||
        !("backend" in row) ||
        !("allocated" in row)
      )
        throw new Error("Missing allocation result.");
      return { backend: row.backend, number: row.allocated };
    }),
  );
  check(
    allocations[0]!.backend !== allocations[1]!.backend,
    "two-independent-overlapping-postgres-connections",
  );
  check(
    allocations[0]!.number !== allocations[1]!.number,
    "concurrent-order-number-allocation-unique",
  );

  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jh1sAAAAASUVORK5CYII=",
    "base64",
  );
  for (const bucket of ["catalogue", "invoices"]) {
    const path = `phase15-validation/${run}/probe.${bucket === "catalogue" ? "png" : "pdf"}`;
    const data =
      bucket === "catalogue"
        ? png
        : Buffer.from("%PDF-1.4\n% isolated validation fixture\n%%EOF\n");
    const uploadedResult = await admin.storage
      .from(bucket)
      .upload(path, data, {
        contentType: bucket === "catalogue" ? "image/png" : "application/pdf",
      });
    check(!uploadedResult.error, `${bucket}-server-upload`);
    uploaded.push({ bucket, path });
    check(
      !!(await anonymous.storage.from(bucket).download(path)).error,
      `${bucket}-anonymous-download-denied`,
    );
    check(
      !!(await customer.storage.from(bucket).download(path)).error,
      `${bucket}-customer-download-denied`,
    );
    check(
      !!(await customer.storage.from(bucket).createSignedUrl(path, 30)).error,
      `${bucket}-customer-signing-denied`,
    );
    const signed = await admin.storage.from(bucket).createSignedUrl(path, 30);
    check(!signed.error && signed.data?.signedUrl, `${bucket}-server-signing`);
    check(
      (
        await fetch(signed.data.signedUrl, {
          signal: AbortSignal.timeout(20000),
        })
      ).status === 200,
      `${bucket}-signed-download`,
    );
  }

  if (appOrigin) {
    for (const path of ["/account", "/admin"]) {
      const response = await request(path);
      check(
        response.status === 307 &&
          response.headers.get("location") === "/login",
        `anonymous-${path.slice(1)}-redirect`,
      );
    }
    const page = await request("/login");
    const form = formFromHtml(await page.text());
    form.set("email", users[0]!.email);
    form.set("password", users[0]!.password);
    const response = await request("/login", {
      method: "POST",
      body: form,
      headers: { origin: appOrigin },
    });
    check(
      response.status === 303 &&
        response.headers.get("location") === "/account",
      "existing-sign-in-server-action",
    );
    check(
      [...cookieJar.keys()].some((name) => name.includes("auth-token")),
      "server-action-wrote-auth-cookies",
    );
    const account = await request("/account");
    const html = await account.text();
    check(
      account.status === 200 && html.includes(users[0]!.email),
      "existing-account-route-authenticated",
    );
    check(
      account.headers.get("cache-control")?.includes("no-store"),
      "authenticated-response-uncacheable",
    );
    const profileSave = await request("/account/profile", {
      method: "POST",
      headers: { origin: getAppOrigin(), "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: "Isolated profile validation",
        phone: "0701581227",
      }),
    });
    check(
      profileSave.status === 200,
      "existing-profile-api-uses-authenticated-owner",
    );
    const savedProfile = await customer
      .from("customer_profiles")
      .select("full_name,phone")
      .eq("user_id", users[0]!.id)
      .single();
    check(
      !savedProfile.error &&
        savedProfile.data.full_name === "Isolated profile validation" &&
        savedProfile.data.phone === "0701581227",
      "profile-persisted-in-real-database",
    );
    const profileReload = await request("/account");
    check(
      profileReload.status === 200 &&
        (await profileReload.text()).includes("Isolated profile validation"),
      "profile-restored-in-account-html",
    );
    const profileSpoof = await request("/account/profile", {
      method: "POST",
      headers: { origin: getAppOrigin(), "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: users[1]!.id,
        full_name: "Spoofed",
        phone: "",
      }),
    });
    check(profileSpoof.status === 400, "profile-cannot-submit-another-owner");
    const profileCsrf = await request("/account/profile", {
      method: "POST",
      headers: {
        origin: "https://attacker.invalid",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ full_name: "Spoofed", phone: "" }),
    });
    check(profileCsrf.status === 403, "profile-rejects-cross-origin-write");
    const cookieName = `sb-${ref}-auth-token`;
    const readSessionCookie = () => {
      const encoded = [...cookieJar]
        .filter(
          ([name]) => name === cookieName || name.startsWith(`${cookieName}.`),
        )
        .sort(
          ([a], [b]) =>
            Number(a.split(".").at(-1) ?? 0) - Number(b.split(".").at(-1) ?? 0),
        )
        .map(([, value]) => value)
        .join("");
      if (!encoded.startsWith("base64-"))
        throw new Error(
          "Unexpected session cookie encoding; values suppressed.",
        );
      const value: unknown = JSON.parse(
        Buffer.from(encoded.slice(7), "base64url").toString("utf8"),
      );
      if (typeof value !== "object" || value === null)
        throw new Error("Invalid session cookie structure.");
      return value as Record<string, unknown>;
    };
    const sessionBeforeRefresh = readSessionCookie();
    const expired = {
      ...sessionBeforeRefresh,
      expires_at: Math.floor(Date.now() / 1000) - 60,
      expires_in: 0,
    };
    for (const name of [...cookieJar.keys()])
      if (name === cookieName || name.startsWith(`${cookieName}.`))
        cookieJar.delete(name);
    // Only local expiry metadata changes; signed access/refresh tokens are untouched.
    for (const chunk of createChunks(
      cookieName,
      `base64-${Buffer.from(JSON.stringify(expired)).toString("base64url")}`,
    ))
      cookieJar.set(chunk.name, chunk.value);
    const refreshedAccount = await request("/account");
    check(
      refreshedAccount.status === 200,
      "existing-proxy-refreshed-expired-session",
    );
    check(
      readSessionCookie().refresh_token !== sessionBeforeRefresh.refresh_token,
      "proxy-wrote-rotated-session-cookies",
    );
    check(
      refreshedAccount.headers.get("cache-control")?.includes("no-store") &&
        refreshedAccount.headers.get("pragma") === "no-cache",
      "proxy-refresh-cache-headers",
    );
    check(
      (await request("/admin")).status === 404,
      "existing-admin-guard-rejected-customer",
    );
    const signOutForm = formFromHtml(html);
    const out = await request("/account", {
      method: "POST",
      body: signOutForm,
      headers: { origin: appOrigin },
    });
    check(
      out.status === 303 && out.headers.get("location") === "/",
      "existing-sign-out-server-action",
    );
    check(
      ![...cookieJar.keys()].some((name) => name.includes("auth-token")),
      "sign-out-cleared-auth-cookies",
    );
    check(
      (await request("/account")).status === 307,
      "signed-out-account-protected",
    );
  }
  const token = (await customer.auth.getSession()).data.session?.refresh_token;
  check(!(await customer.auth.signOut()).error, "live-sdk-sign-out");
  if (token) {
    const retry = await client().auth.refreshSession({ refresh_token: token });
    check(!!retry.error, "signed-out-refresh-token-rejected");
  }
  console.log(
    JSON.stringify(
      {
        projectRef: ref,
        checksPassed: passed,
        administratorCreated: false,
        sharedStockConcurrency:
          "not tested: retained inventory/order rows prevent safe committed-fixture cleanup; transaction test is sequential",
      },
      null,
      2,
    ),
  );
} finally {
  const cleanupFailures: string[] = [];
  await customer.auth.signOut();
  await otherCustomer.auth.signOut();
  for (const item of uploaded) {
    if ((await admin.storage.from(item.bucket).remove([item.path])).error)
      cleanupFailures.push(`${item.bucket} fixture`);
  }
  for (const user of users) {
    const lookup = await admin.auth.admin.getUserById(user.id);
    if (lookup.data.user?.user_metadata.validation_run !== run) {
      cleanupFailures.push("customer ownership check");
      continue;
    }
    if ((await admin.auth.admin.deleteUser(user.id)).error)
      cleanupFailures.push("temporary customer");
  }
  const parent = await realpath(tmpdir()),
    target = await realpath(temporary),
    child = relative(parent, target);
  if (
    child.startsWith("..") ||
    isAbsolute(child) ||
    !child.startsWith("lohas-integration-")
  )
    throw new Error("Refusing unsafe temporary cleanup.");
  await rm(target, { recursive: true });
  if (cleanupFailures.length)
    throw new Error(
      `Cleanup needs attention: ${cleanupFailures.join(", ")}. Fixture IDs remain in ignored supabase/.temp/validation-users.json.`,
    );
  await rm("supabase/.temp/validation-users.json", { force: true });
  console.log(
    "Temporary Auth users and Storage objects removed; database fixtures were rolled back.",
  );
}
