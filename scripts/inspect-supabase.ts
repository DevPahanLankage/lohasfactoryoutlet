import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "../src/lib/env/public";
import { createPrivilegedClient } from "../src/lib/supabase/admin";

// Read-only probe. Run via npm run supabase:inspect; never prints credentials/data.
process.loadEnvFile(".env.local");
const expectedRef = process.argv[2];
if (!expectedRef || !/^[a-z]{20}$/.test(expectedRef)) throw new Error("Supply the expected 20-letter project reference.");
const env = getPublicSupabaseEnv();
if (new URL(env.url).hostname !== `${expectedRef}.supabase.co`) throw new Error("Refusing to inspect an unexpected project.");
const anonymous = createClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const privileged = createPrivilegedClient();
const expectedTables = [
  "banners", "brands", "cart_items", "carts", "categories", "customer_addresses", "customer_profiles",
  "delivery_zones", "homepage_sections", "inventory", "invoices", "order_discounts", "order_items",
  "order_status_history", "orders", "payment_events", "payment_transactions", "product_categories",
  "product_colours", "product_images", "product_variants", "products", "promotion_products", "promotions",
  "refunds", "sizes", "stock_reservation_items", "stock_reservations", "store_settings"
] as const;
const tableChecks = [];
for (const table of expectedTables) {
  const results = await Promise.all([
    anonymous.from(table).select("*").limit(0),
    privileged.from(table).select("*").limit(0)
  ]);
  tableChecks.push({ table, anonymousStatus: results[0]!.status, anonymousCode: results[0]!.error?.code ?? null,
    serverStatus: results[1]!.status, serverCode: results[1]!.error?.code ?? null });
}
const settingsResponse = await fetch(`${env.url}/auth/v1/settings`, { headers: { apikey: env.key }, signal: AbortSignal.timeout(20000) });
const settings: unknown = await settingsResponse.json();
const values = typeof settings === "object" && settings !== null ? settings as Record<string, unknown> : {};
const providers = typeof values.external === "object" && values.external !== null ? values.external as Record<string, unknown> : {};
const users = await privileged.auth.admin.listUsers({ page: 1, perPage: 1 });
const buckets = await privileged.storage.listBuckets();
const privateSchema = await fetch(`${env.url}/rest/v1/admin_users?select=user_id&limit=0`, {
  headers: { apikey: env.key, "Accept-Profile": "private" }, signal: AbortSignal.timeout(20000)
});
console.log(JSON.stringify({
  projectRef: expectedRef, readOnly: true,
  apiSecretAccepted: !users.error, apiSecretErrorCode: users.error?.code ?? null,
  auth: { status: settingsResponse.status, signupDisabled: values.disable_signup, emailEnabled: providers.email, emailAutoconfirm: values.mailer_autoconfirm },
  buckets: buckets.data?.map((b) => ({ id: b.id, public: b.public })) ?? null,
  storageError: buckets.error?.name ?? null,
  privateSchemaHttpStatus: privateSchema.status,
  tables: tableChecks,
  limitation: "HTTP probes cannot prove migration history, hidden schema contents, SQL grants, constraints, or RLS policies. Inspect PostgreSQL before migrating."
}, null, 2));
if (users.error || buckets.error || tableChecks.some((t) => t.serverStatus !== 200)) process.exitCode = 1;
