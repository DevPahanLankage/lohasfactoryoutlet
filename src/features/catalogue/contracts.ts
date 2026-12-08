import { z } from "zod";
import { moneySchema } from "@/lib/money";

import { publicBusinessSchema, offerSchema } from "@/features/store/contracts";

const named = z.object({ name: z.string(), slug: z.string() });
export const productSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  base_price: moneySchema,
  discounted_price: moneySchema.nullable(),
  brand: named.nullable(),
  is_featured: z.boolean(),
  available: z.number().int().nonnegative(),
  colours: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      hex_code: z.string().nullable(),
    }),
  ),
  images: z.array(
    z.object({
      id: z.uuid(),
      colour_id: z.uuid().nullable(),
      alt_text: z.string(),
      is_main: z.boolean(),
    }),
  ),
  variants: z.array(
    z.object({
      id: z.uuid(),
      colour_id: z.uuid(),
      size_id: z.uuid(),
      size_name: z.string(),
      available: z.number().int().nonnegative(),
      price_override: moneySchema.nullable(),
    }),
  ),
});
export type PublicProduct = z.infer<typeof productSchema>;
export type PublicImage = PublicProduct["images"][number];
export const catalogueSchema = z.object({
  total: z.number().int(),
  page: z.number().int(),
  products: z.array(productSchema),
});
export const contextSchema = z.object({
  settings: publicBusinessSchema,
  promotions: z.array(offerSchema),
  categories: z.array(
    named.extend({ id: z.uuid(), parent_id: z.uuid().nullable() }),
  ),
  brands: z.array(named.extend({ id: z.uuid() })),
  sizes: z.array(z.string()),
  colours: z.array(z.string()),
  sections_configured: z.boolean(),
  sections: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      kind: z.enum(["text", "category", "product_collection"]),
      content: z.unknown(),
    }),
  ),
  banners: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      alt_text: z.string(),
      link_path: z.string().nullable(),
      description: z.string(),
    }),
  ),
});
export type StoreContext = z.infer<typeof contextSchema>;

const priceFilter = z
  .string()
  .regex(/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/)
  .or(z.literal(""))
  .default("");
export const collectionSchema = z.enum([
  "",
  "new-arrivals",
  "best-sellers",
  "exclusive-deals",
  "limited-stock",
  "featured-products",
]);
export const filterSchema = z
  .object({
    product_ids: z.array(z.uuid()).max(48).optional(),
    search: z.string().trim().max(120).default(""),
    category: z.string().max(200).default(""),
    brand: z.string().max(200).default(""),
    size: z.string().max(50).default(""),
    colour: z.string().max(80).default(""),
    min: priceFilter,
    max: priceFilter,
    availability: z.enum(["", "in-stock", "out-of-stock"]).default(""),
    sort: z
      .enum(["newest", "price-asc", "price-desc", "name", "featured"])
      .default("newest"),
    collection: collectionSchema.default(""),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.number().int().min(1).max(48).default(24),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(200)
      .optional(),
  })
  .refine((v) => !v.min || !v.max || Number(v.min) <= Number(v.max), {
    message: "Minimum price must not exceed maximum price.",
  });
export type CatalogueFilters = z.infer<typeof filterSchema>;
