import { z } from "zod";
import { moneySchema, moneyToMinorUnits } from "@/lib/money";
import { safeLocalPath } from "@/features/catalogue/model";

export const days = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
export const hoursSchema = z
  .object({
    state: z.enum(["unknown", "closed", "open"]),
    opens: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .or(z.literal(""))
      .default(""),
    closes: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .or(z.literal(""))
      .default(""),
  })
  .refine(
    (v) =>
      v.state !== "open" || (!!v.opens && !!v.closes && v.opens < v.closes),
    { message: "Opening time must be before closing time on the same day." },
  );
const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().default(null);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{9,32}$/, "Enter a valid phone number.");
const social = (hosts: string[]) =>
  optionalText(1000).refine(
    (v) => {
      if (!v) return true;
      try {
        const u = new URL(v);
        return (
          u.protocol === "https:" &&
          !u.username &&
          !u.password &&
          hosts.includes(u.hostname.toLowerCase())
        );
      } catch {
        return false;
      }
    },
    { message: "Enter an HTTPS URL on the expected website." },
  );
export const businessFields = {
  business_name: z.string().trim().min(1).max(200),
  address: z.string().trim().min(1).max(500),
  phone,
  email: z.email().or(z.literal("")).nullable().default(null),
  whatsapp_phone: phone.or(z.literal("")).nullable().default(null),
  maps_url: social([
    "google.com",
    "www.google.com",
    "maps.google.com",
    "maps.app.goo.gl",
    "goo.gl",
  ]),
  instagram_url: social(["instagram.com", "www.instagram.com"]),
  facebook_url: social([
    "facebook.com",
    "www.facebook.com",
    "m.facebook.com",
    "fb.com",
    "www.fb.com",
  ]),
  opening_hours: z.partialRecord(z.enum(days), hoursSchema),
  about_title: optionalText(200),
  about_body: optionalText(10000),
  contact_title: optionalText(200),
  contact_body: optionalText(5000),
};
export const publicBusinessSchema = z.object(businessFields);
export const businessInputSchema = z.object({
  ...businessFields,
  updated_at: z.string().min(1),
});
export const promotionBase = z.object({
  id: z.uuid(),
  updated_at: z.string().nullable().optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,40}$/),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).default(""),
  kind: z.enum(["fixed", "percentage"]),
  fixed_amount: moneySchema.nullable(),
  percentage: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/)
    .nullable(),
  minimum_subtotal: moneySchema,
  maximum_discount: moneySchema.nullable(),
  max_redemptions: z.number().int().min(1).max(1000000000).nullable(),
  starts_at: z.iso.datetime({ offset: true }),
  ends_at: z.iso.datetime({ offset: true }),
  is_active: z.boolean(),
  product_ids: z
    .array(z.uuid())
    .max(500)
    .refine((v) => new Set(v).size === v.length),
});
export const promotionInputSchema = promotionBase.superRefine((v, c) => {
  if (new Date(v.starts_at) >= new Date(v.ends_at))
    c.addIssue({
      code: "custom",
      message: "End time must be after start time.",
    });
  if (
    v.kind === "fixed" &&
    (!v.fixed_amount || moneyToMinorUnits(v.fixed_amount) <= 0n)
  )
    c.addIssue({
      code: "custom",
      message: "A fixed discount must be greater than zero.",
    });
  if (
    v.kind === "percentage" &&
    (!v.percentage || Number(v.percentage) <= 0 || Number(v.percentage) > 100)
  )
    c.addIssue({
      code: "custom",
      message: "Percentage must be greater than zero and at most 100.",
    });
});
export const sectionContentSchema = z.object({
  collection: z
    .enum([
      "",
      "new-arrivals",
      "best-sellers",
      "exclusive-deals",
      "limited-stock",
      "featured-products",
    ])
    .default(""),
  category: z.string().max(200).default(""),
  brand: z.string().max(200).default(""),
  body: z.string().max(2000).default(""),
  limit: z.number().int().min(1).max(12).default(4),
  product_ids: z.array(z.uuid()).max(48).default([]),
  brand_ids: z.array(z.uuid()).max(100).default([]),
});
export const sectionInputSchema = z
  .object({
    id: z.uuid(),
    updated_at: z.string().nullable().optional(),
    key: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(100),
    title: z.string().trim().min(1).max(200),
    kind: z.enum(["text", "category", "product_collection"]),
    content: sectionContentSchema,
    sort_order: z.number().int().min(0).max(10000),
    is_active: z.boolean(),
  })
  .refine((v) => v.kind !== "category" || !!v.content.category, {
    message: "Select a category for a category section.",
  });
export const bannerInputSchema = z
  .object({
    id: z.uuid(),
    updated_at: z.string().nullable().optional(),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).default(""),
    alt_text: z.string().trim().min(1).max(300),
    link_path: z
      .string()
      .max(1000)
      .nullable()
      .refine((v) => !v || !!safeLocalPath(v), {
        message:
          "Use a local path such as /shop, without spaces or external URLs.",
      }),
    starts_at: z.iso.datetime({ offset: true }).nullable(),
    ends_at: z.iso.datetime({ offset: true }).nullable(),
    sort_order: z.number().int().min(0).max(10000),
    is_active: z.boolean(),
  })
  .refine(
    (v) =>
      !v.starts_at || !v.ends_at || new Date(v.starts_at) < new Date(v.ends_at),
    { message: "End time must be after start time." },
  );
export const orderIdsSchema = z.object({
  ids: z
    .array(z.uuid())
    .max(1000)
    .refine((v) => new Set(v).size === v.length),
});
export const offerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  code: z.string(),
  kind: z.enum(["fixed", "percentage"]),
  fixed_amount: moneySchema.nullable(),
  percentage: z.string().nullable(),
  minimum_subtotal: moneySchema,
  maximum_discount: moneySchema.nullable(),
  ends_at: z.string(),
  product_scoped: z.boolean(),
});
export type Offer = z.infer<typeof offerSchema>;
const choice = z.object({ id: z.uuid(), name: z.string() });
export const storeDataSchema = z.object({
  settings: businessInputSchema,
  promotions: z.array(promotionBase.extend({ redemptions: z.number() })),
  sections: z.array(sectionInputSchema),
  banners: z.array(bannerInputSchema.extend({ has_image: z.boolean() })),
  products: z.array(choice.extend({ status: z.string() })),
  brands: z.array(choice.extend({ slug: z.string() })),
  categories: z.array(choice.extend({ slug: z.string() })),
});
export type StoreData = z.infer<typeof storeDataSchema>;
export type Promotion = z.infer<typeof promotionBase>;
export type Section = z.infer<typeof sectionInputSchema>;
export type Banner = z.infer<typeof bannerInputSchema>;
export type Business = z.infer<typeof businessInputSchema>;
export function promotionState(
  p: { is_active: boolean; starts_at: string; ends_at: string },
  now = Date.now(),
) {
  return !p.is_active
    ? "inactive"
    : new Date(p.ends_at).getTime() <= now
      ? "expired"
      : new Date(p.starts_at).getTime() > now
        ? "scheduled"
        : "active";
}
