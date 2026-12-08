import { z } from "zod";
import { moneySchema } from "@/lib/money";

export const productRowSchema = z.object({
  id: z.uuid(),
  revision: z.number(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  brand_id: z.uuid().nullable(),
  base_price: moneySchema,
  discounted_price: moneySchema.nullable(),
  is_featured: z.boolean(),
  status: z.enum(["draft", "active", "archived"]),
  updated_at: z.string(),
});
export const taxonomyRowSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string().optional(),
  parent_id: z.uuid().nullable().optional(),
  is_active: z.boolean().optional(),
  sort_order: z.number().optional(),
});
export const imageRowSchema = z.object({
  id: z.uuid(),
  product_id: z.uuid(),
  colour_id: z.uuid().nullable(),
  storage_path: z.string(),
  alt_text: z.string(),
  sort_order: z.number(),
  is_main: z.boolean(),
});
export const catalogueDataSchema = z.object({
  products: z.array(productRowSchema),
  total: z.number(),
  categories: z.array(taxonomyRowSchema),
  brands: z.array(taxonomyRowSchema),
  sizes: z.array(taxonomyRowSchema),
  colours: z.array(
    z.object({
      id: z.uuid(),
      product_id: z.uuid(),
      name: z.string(),
      hex_code: z.string().nullable(),
      sort_order: z.number(),
    }),
  ),
  variants: z.array(
    z.object({
      id: z.uuid(),
      product_id: z.uuid(),
      colour_id: z.uuid(),
      size_id: z.uuid(),
      sku: z.string(),
      is_active: z.boolean(),
      stock_on_hand: z.number(),
    }),
  ),
  images: z.array(imageRowSchema),
  product_categories: z.array(z.object({ product_id: z.uuid(), category_id: z.uuid() })),
  summary: z.object({
    products: z.number(),
    published: z.number(),
    drafts: z.number(),
    cleanup_pending: z.number(),
  }),
});
export type CatalogueData = z.infer<typeof catalogueDataSchema>;
export type ProductRow = z.infer<typeof productRowSchema>;
export type TaxonomyRow = z.infer<typeof taxonomyRowSchema>;
export type AdminImage = z.infer<typeof imageRowSchema> & { url: string | null };
export const inventoryRowSchema = z.object({
  variant_id: z.uuid(),
  product_id: z.uuid(),
  product_name: z.string(),
  product_status: z.string(),
  brand: z.string().nullable(),
  sku: z.string(),
  colour: z.string(),
  size: z.string(),
  is_active: z.boolean(),
  on_hand: z.number(),
  reserved: z.number(),
  available: z.number(),
  updated_at: z.string(),
});
export const inventoryDataSchema = z.object({
  rows: z.array(inventoryRowSchema),
  total: z.number(),
  threshold: z.number(),
});
export type InventoryRow = z.infer<typeof inventoryRowSchema>;
