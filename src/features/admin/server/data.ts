import "server-only";
import { z } from "zod";
import { requireAdmin } from "@/features/auth/server/guards";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";
import { catalogueDataSchema, inventoryDataSchema, type AdminImage } from "../contracts";
import { listFilterSchema } from "../schemas";

export async function getCatalogueData(
  input: {
    search?: string;
    status?: string;
    brand?: string;
    page?: string | number;
    productId?: string;
  } = {},
) {
  const { user, supabase } = await requireAdmin();
  const filters = listFilterSchema.parse(input);
  const { data, error } = await createPrivilegedClient().rpc("admin_catalogue_data", {
    p_actor_id: user.id,
    p_search: filters.search,
    p_status: filters.status,
    p_page: filters.page,
    ...(filters.brand ? { p_brand_id: filters.brand } : {}),
    ...(input.productId ? { p_product_id: z.uuid().parse(input.productId) } : {}),
  });
  if (error)
    throw new AppError(
      "UNAVAILABLE",
      "The catalogue could not be loaded. Check the catalogue migration and server configuration.",
    );
  const catalogue = catalogueDataSchema.parse(data);
  let images: AdminImage[] = catalogue.images.map((i) => ({ ...i, url: null }));
  if (images.length) {
    const signed = await supabase.storage.from("catalogue").createSignedUrls(
      images.map((i) => i.storage_path),
      600,
    );
    images = images.map((i) => ({
      ...i,
      url: signed.data?.find((s) => s.path === i.storage_path)?.signedUrl ?? null,
    }));
  }
  return { ...catalogue, images };
}

export async function getInventoryData(input: {
  search?: string;
  brand?: string;
  stock?: string;
  page?: string | number;
}) {
  const { user } = await requireAdmin();
  const filters = listFilterSchema
    .extend({ stock: z.enum(["", "out", "low", "available"]).default("") })
    .parse(input);
  const { data, error } = await createPrivilegedClient().rpc("admin_inventory_data", {
    p_actor_id: user.id,
    p_search: filters.search,
    p_stock: filters.stock,
    p_page: filters.page,
    ...(filters.brand ? { p_brand_id: filters.brand } : {}),
  });
  if (error) throw new AppError("UNAVAILABLE", "Inventory is temporarily unavailable.");
  return inventoryDataSchema.parse(data);
}
