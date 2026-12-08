import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { createPrivilegedClient } from "../src/lib/supabase/admin";
import { getPublicSupabaseEnv } from "../src/lib/env/public";
import {
  catalogueSchema,
  contextSchema,
} from "../src/features/catalogue/contracts";

process.loadEnvFile(".env.local");
const [ref, origin] = process.argv.slice(2),
  env = getPublicSupabaseEnv();
if (
  !ref ||
  new URL(env.url).hostname !== `${ref}.supabase.co` ||
  (await readFile("supabase/.temp/project-ref", "utf8")).trim() !== ref
)
  throw new Error("Unexpected project target.");
if (
  origin &&
  !["http://127.0.0.1:3100", "http://localhost:3100"].includes(origin)
)
  throw new Error("Only the isolated local production server is supported.");
const client = createPrivilegedClient(),
  checks: string[] = [],
  path = `validation/storefront-${randomUUID()}.webp`;
function check(ok: unknown, label: string): asserts ok {
  if (!ok)
    throw new Error(
      `Validation failed: ${label}. Sensitive details suppressed.`,
    );
  checks.push(label);
}
const catalogue = await client.rpc("storefront_catalogue", {
  p_query: { limit: 1 },
});
check(
  !catalogue.error && catalogueSchema.safeParse(catalogue.data).success,
  "real-published-projection-and-contract",
);
const context = await client.rpc("storefront_context");
check(
  !context.error && contextSchema.safeParse(context.data).success,
  "real-store-context-and-contract",
);
const missing = randomUUID(),
  image = await client.rpc("storefront_image", { p_id: missing });
check(!image.error && image.data === null, "missing-image-not-authorized");
const denied = await fetch(`${env.url}/rest/v1/rpc/storefront_catalogue`, {
  method: "POST",
  headers: { apikey: env.key, "Content-Type": "application/json" },
  body: "{}",
  signal: AbortSignal.timeout(15000),
});
check(!denied.ok, "anonymous-cannot-call-service-projection");
let uploaded = false;
try {
  const bytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#d8d2c5" },
  })
    .webp()
    .toBuffer();
  const upload = await client.storage
    .from("catalogue")
    .upload(path, bytes, { contentType: "image/webp", upsert: false });
  check(!upload.error, "isolated-storage-probe-upload");
  uploaded = true;
  const publicFile = await fetch(
    `${env.url}/storage/v1/object/public/catalogue/${path}`,
    { signal: AbortSignal.timeout(15000) },
  );
  check(!publicFile.ok, "catalogue-bucket-remains-private");
  const direct = await fetch(
    `${env.url}/storage/v1/object/authenticated/catalogue/${path}`,
    { headers: { apikey: env.key }, signal: AbortSignal.timeout(15000) },
  );
  check(!direct.ok, "anonymous-cannot-download-private-object");
  const signed = await client.storage
    .from("catalogue")
    .createSignedUrl(path, 120);
  check(!signed.error && signed.data, "real-server-signing");
  const download = await fetch(signed.data.signedUrl, {
    signal: AbortSignal.timeout(15000),
  });
  check(
    download.ok && Buffer.from(await download.arrayBuffer()).equals(bytes),
    "real-signed-image-round-trip",
  );
  if (origin) {
    for (const route of [
      "/",
      "/shop",
      "/brands",
      "/about",
      "/contact",
      "/cart",
    ]) {
      const response = await fetch(`${origin}${route}`, {
        signal: AbortSignal.timeout(20000),
      });
      check(
        response.ok &&
          !(await response.text()).includes("We couldn’t load this edit."),
        `production-route-${route}`,
      );
    }
    for (const route of [
      `/media/product/${missing}`,
      `/media/product/${missing}?path=${encodeURIComponent(path)}`,
      `/api/catalogue/availability/validation-${missing}`,
    ])
      check(
        (
          await fetch(`${origin}${route}`, {
            signal: AbortSignal.timeout(20000),
          })
        ).status === 404,
        "production-public-boundary",
      );
  }
} finally {
  if (uploaded) {
    const removal = await client.storage.from("catalogue").remove([path]);
    check(!removal.error, "isolated-storage-probe-cleaned");
  }
}
console.log(
  JSON.stringify(
    {
      projectRef: ref,
      checks,
      productionHttpTested: !!origin,
      catalogueProducts: catalogueSchema.parse(catalogue.data).total,
      positivePublishedMedia:
        "isolated browser fixtures; real private Storage signed round-trip checked separately",
    },
    null,
    2,
  ),
);
