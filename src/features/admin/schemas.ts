import { z } from "zod";
import { moneySchema, moneyToMinorUnits } from "@/lib/money";

const uuid = z.uuid();
export const slugSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "Use lowercase letters, numbers and single hyphens for the slug.",
  );
export const colourSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(80),
  hex_code: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .or(z.literal("")),
  sort_order: z.number().int().min(0).max(1000),
});
export const variantSchema = z.object({
  id: uuid,
  colour_id: uuid,
  size_id: uuid,
  sku: z.string().trim().min(1).max(100),
  stock_on_hand: z.number().int().min(0).max(2147483647),
  expected_stock: z.number().int().min(0).max(2147483647).nullable(),
  is_active: z.boolean(),
});
export const productInputSchema = z
  .object({
    id: uuid.nullable(),
    revision: z.number().int().positive().nullable(),
    name: z.string().trim().min(1, "Enter a product name.").max(200),
    slug: slugSchema,
    description: z.string().max(20000),
    brand_id: uuid.nullable(),
    base_price: moneySchema.refine(
      (v) => !moneySchema.safeParse(v).success || moneyToMinorUnits(v) > 0n,
      "Regular price must be positive.",
    ),
    discounted_price: moneySchema.nullable(),
    is_featured: z.boolean(),
    status: z.enum(["draft", "active", "archived"]),
    category_ids: z.array(uuid).max(50),
    colours: z.array(colourSchema).max(30),
    variants: z.array(variantSchema).max(300),
  })
  .superRefine((value, ctx) => {
    if (value.id !== null && value.revision === null) {
      ctx.addIssue({
        code: "custom",
        path: ["revision"],
        message: "Reload this product before saving its changes.",
      });
    }
    if (
      !moneySchema.safeParse(value.base_price).success ||
      (value.discounted_price !== null &&
        !moneySchema.safeParse(value.discounted_price).success)
    )
      return;
    if (
      value.discounted_price &&
      (moneyToMinorUnits(value.discounted_price) <= 0n ||
        moneyToMinorUnits(value.discounted_price) >=
          moneyToMinorUnits(value.base_price))
    )
      ctx.addIssue({
        code: "custom",
        path: ["discounted_price"],
        message: "Sale price must be positive and lower than regular price.",
      });
    const colours = new Set(value.colours.map((c) => c.id));
    if (
      colours.size !== value.colours.length ||
      new Set(value.colours.map((c) => c.name.toLowerCase())).size !==
        value.colours.length
    )
      ctx.addIssue({ code: "custom", message: "Colour names must be unique." });
    if (
      new Set(value.variants.map((v) => `${v.colour_id}:${v.size_id}`)).size !==
        value.variants.length ||
      new Set(value.variants.map((v) => v.id)).size !== value.variants.length ||
      new Set(value.variants.map((v) => v.sku)).size !== value.variants.length
    )
      ctx.addIssue({
        code: "custom",
        message: "Each colour-size combination and SKU must be unique.",
      });
    if (value.variants.some((v) => !colours.has(v.colour_id)))
      ctx.addIssue({
        code: "custom",
        message: "Every variant must belong to a product colour.",
      });
    if (new Set(value.category_ids).size !== value.category_ids.length)
      ctx.addIssue({ code: "custom", message: "Categories must be unique." });
  });
export type ProductInput = z.infer<typeof productInputSchema>;
export const taxonomyInputSchema = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(1).max(150),
  slug: slugSchema.or(z.literal("")),
  parent_id: uuid.nullable(),
  is_active: z.boolean(),
  sort_order: z.number().int().min(0).max(10000),
});
export const taxonomyKindSchema = z.enum(["categories", "brands", "sizes"]);
export type TaxonomyKind = z.infer<typeof taxonomyKindSchema>;
export type TaxonomyInput = z.infer<typeof taxonomyInputSchema>;
export const imageInputSchema = z.object({
  product_id: uuid,
  image_id: uuid.nullable(),
  colour_id: uuid.nullable(),
  alt_text: z.string().trim().min(1).max(300),
  is_main: z.boolean(),
  sort_order: z.number().int().min(0).max(1000),
});
export const listFilterSchema = z.object({
  search: z.string().trim().max(100).default(""),
  status: z.enum(["", "draft", "active", "archived"]).default(""),
  brand: uuid.optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 200);
}
export function normalizePrice(value: string) {
  const match = /^(0|[1-9]\d{0,9})(?:\.(\d{0,2}))?$/.exec(value.trim());
  return match ? `${match[1]}.${(match[2] ?? "").padEnd(2, "0")}` : value;
}
export { discountPercentage } from "@/lib/money";
