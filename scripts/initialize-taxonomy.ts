import { z } from "zod";
import { getPublicSupabaseEnv } from "../src/lib/env/public";
import { createPrivilegedClient } from "../src/lib/supabase/admin";

// Explicit, optional starter data from the user's brief. Never runs in migrations,
// builds, page rendering or signup; existing catalogue records are not overwritten.
process.loadEnvFile(".env.local");
const [ref, user] = process.argv.slice(2),
  actor = z.uuid().parse(user);
if (!ref || new URL(getPublicSupabaseEnv().url).hostname !== `${ref}.supabase.co`)
  throw new Error("Supply the intended project reference and provisioned administrator UUID.");
const client = createPrivilegedClient();
const permission = await client.rpc("admin_catalogue_data", { p_actor_id: actor });
if (permission.error)
  throw new Error("Provision the intended administrator before initializing catalogue examples.");
let created = 0;
async function ensure(
  kind: "categories" | "brands",
  name: string,
  slug: string,
  parent: string | null = null,
) {
  const existing = await client.from(kind).select("id").eq("slug", slug).maybeSingle();
  if (existing.error) throw new Error("Could not inspect existing taxonomy.");
  if (existing.data) return existing.data.id;
  const result = await client.rpc("admin_manage_taxonomy", {
    p_actor_id: actor,
    p_kind: kind,
    p_payload: { id: null, name, slug, parent_id: parent, is_active: true, sort_order: 0 },
  });
  if (result.error)
    throw new Error(
      "Starter taxonomy stopped; existing rows were preserved. Review the catalogue before retrying.",
    );
  created++;
  return result.data;
}
const clothing = await ensure("categories", "Clothing", "clothing");
for (const [name, slug] of [
  ["T-shirts", "t-shirts"],
  ["Shirts", "shirts"],
  ["Polos", "polos"],
  ["Hoodies", "hoodies"],
  ["Jackets", "jackets"],
  ["Trousers", "trousers"],
  ["Shorts", "shorts"],
] as const)
  await ensure("categories", name, slug, clothing);
const accessories = await ensure("categories", "Accessories", "accessories");
for (const [name, slug] of [
  ["Wallets", "wallets"],
  ["Belts", "belts"],
  ["Caps", "caps"],
  ["Socks", "socks"],
  ["Bags", "bags"],
] as const)
  await ensure("categories", name, slug, accessories);
for (const [name, slug] of [
  ["Nike", "nike"],
  ["Adidas", "adidas"],
  ["Puma", "puma"],
  ["Ralph Lauren", "ralph-lauren"],
  ["Gucci", "gucci"],
  ["Louis Vuitton", "louis-vuitton"],
  ["Lacoste", "lacoste"],
] as const)
  await ensure("brands", name, slug);
console.log(
  `Created ${created} missing category/brand examples. No products or stock were created.`,
);
