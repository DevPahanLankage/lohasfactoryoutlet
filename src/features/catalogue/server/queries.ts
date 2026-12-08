import "server-only";
import { cache } from "react";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";
import { catalogueSchema, contextSchema, filterSchema } from "../contracts";

/** Fixed published-only SQL projection; never returns stock/holds or service credentials.
 * React cache deduplicates only within a render. No cross-request stock cache. */
export async function listPublishedProducts(input: unknown = {}) {
  const query = filterSchema.parse(input);
  const { data, error } = await createPrivilegedClient().rpc(
    "storefront_catalogue",
    { p_query: query },
  );
  if (error)
    throw new AppError(
      "UNAVAILABLE",
      "The catalogue is temporarily unavailable.",
    );
  return catalogueSchema.parse(data);
}

export const getStoreContext = cache(async () => {
  const { data, error } =
    await createPrivilegedClient().rpc("storefront_context");
  if (error)
    throw new AppError(
      "UNAVAILABLE",
      "Store information is temporarily unavailable.",
    );
  return contextSchema.parse(data);
});
export const getPublishedProduct = cache(async (slug: string) => {
  if (!filterSchema.shape.slug.safeParse(slug).success) return null;
  return (await listPublishedProducts({ slug, limit: 1 })).products[0] ?? null;
});
