import { z } from "zod";
import { moneySchema } from "@/lib/money";
export const cartItemSchema = z.object({
  variant_id: z.uuid(),
  product_id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  colour: z.string(),
  size: z.string(),
  image_id: z.uuid().nullable(),
  quantity: z.number().int().positive(),
  unit_price: moneySchema,
  regular_price: moneySchema,
  line_total: moneySchema,
  available: z.number().int().nonnegative(),
  issue: z
    .enum(["unavailable", "insufficient_stock", "price_changed"])
    .nullable(),
});
export const cartSchema = z.object({
  id: z.uuid(),
  revision: z.number().int(),
  notice: z.string().nullable(),
  count: z.number().int(),
  items: z.array(cartItemSchema),
  subtotal: moneySchema,
  pending_order: z.uuid().nullable(),
});
export type Cart = z.infer<typeof cartSchema>;
export const cartMutationSchema = z
  .object({
    action: z.enum([
      "resolve",
      "add",
      "set",
      "remove",
      "change",
      "accept_prices",
    ]),
    variant_id: z.uuid().optional(),
    quantity: z.number().int().min(0).max(100).default(1),
    previous_variant_id: z.uuid().optional(),
  })
  .superRefine((v, c) => {
    if (["add", "set", "remove", "change"].includes(v.action) && !v.variant_id)
      c.addIssue({ code: "custom", message: "Choose a valid variant." });
    if (v.action === "change" && !v.previous_variant_id)
      c.addIssue({
        code: "custom",
        message: "Choose the bag item to replace.",
      });
  });
export const fulfilmentSchema = z.object({
  method: z.enum(["pickup", "delivery"]),
  district: z.string().trim().max(100).default(""),
});
export const quoteInputSchema = z.object({
  fulfilment: fulfilmentSchema,
  code: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9_-]*$/)
    .default(""),
});
export const customerSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name.").max(200),
  email: z.email("Enter a valid email address.").max(254),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{9,24}$/, "Enter a valid phone number."),
});
export const checkoutFieldsSchema = customerSchema
  .extend({
    method: z.enum(["pickup", "delivery"]),
    line1: z.string().trim().max(300).default(""),
    line2: z.string().trim().max(300).default(""),
    city: z.string().trim().max(100).default(""),
    district: z.string().trim().max(100).default(""),
    postal_code: z.string().trim().max(20).default(""),
    instructions: z.string().trim().max(1000).default(""),
    code: z
      .string()
      .trim()
      .max(40)
      .regex(/^[A-Za-z0-9_-]*$/)
      .default(""),
  })
  .superRefine((v, c) => {
    if (v.method === "delivery")
      for (const [key, min] of [
        ["line1", 3],
        ["city", 1],
        ["district", 1],
      ] as const)
        if (v[key].length < min)
          c.addIssue({
            code: "custom",
            path: [key],
            message: `Enter your ${key === "line1" ? "street address" : key}.`,
          });
  });
export const checkoutInputSchema = checkoutFieldsSchema.extend({
  checkout_key: z.uuid(),
  quote_key: z.string().regex(/^[a-f0-9]{32}$/),
  accept_totals: z.literal(true, {
    error: "Review and accept the current order total.",
  }),
});
export type CheckoutFields = z.infer<typeof checkoutFieldsSchema>;
export const quoteSchema = z.object({
  cart: cartSchema,
  subtotal: moneySchema,
  discount_total: moneySchema,
  delivery_fee: moneySchema,
  grand_total: moneySchema,
  quote_key: z.string(),
  zone_name: z.string(),
});
export type Quote = z.infer<typeof quoteSchema>;
export const configurationSchema = z.object({
  delivery_fee: moneySchema,
  pickup_instructions: z.string(),
  reservation_seconds: z.number().int(),
  zones: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      districts: z.array(z.string()),
      fee: moneySchema,
      free_over: moneySchema.nullable(),
    }),
  ),
});
export type CommerceConfiguration = z.infer<typeof configurationSchema>;
export const orderItemSchema = z.object({
  product_name: z.string(),
  brand_name: z.string().nullable(),
  colour_name: z.string(),
  size_name: z.string(),
  sku: z.string(),
  quantity: z.number().int(),
  unit_price: moneySchema,
  regular_unit_price: moneySchema,
  discount_total: moneySchema,
  line_total: moneySchema,
});
export const orderSchema = z.object({
  id: z.uuid(),
  order_number: z.string(),
  order_status: z.string(),
  payment_status: z.string(),
  customer_name: z.string(),
  email: z.string(),
  phone: z.string(),
  fulfilment_method: z.enum(["pickup", "delivery"]),
  shipping_address: z.record(z.string(), z.unknown()),
  seller: z.record(z.string(), z.unknown()),
  placed_at: z.string(),
  subtotal: moneySchema,
  discount_total: moneySchema,
  delivery_fee: moneySchema,
  grand_total: moneySchema,
  reservation_expires_at: z.string().nullable(),
  items: z.array(orderItemSchema),
  payment: z
    .object({
      id: z.uuid(),
      provider: z.string(),
      reference: z.string().nullable(),
      status: z.string(),
      review_required: z.boolean(),
      redirect_url: z.string().nullable(),
    })
    .nullable(),
  reservation: z
    .object({ status: z.string(), expires_at: z.string() })
    .nullable(),
  invoice: z
    .object({ id: z.uuid(), invoice_number: z.string(), issued_at: z.string() })
    .nullable(),
});
export type CommerceOrder = z.infer<typeof orderSchema>;
export const invoiceSchema = z.object({
  id: z.uuid(),
  invoice_number: z.string(),
  issued_at: z.string(),
  seller: z.record(z.string(), z.unknown()),
  buyer: z.record(z.string(), z.unknown()),
  subtotal: moneySchema,
  discount_total: moneySchema,
  delivery_fee: moneySchema,
  tax_total: moneySchema.default("0.00"),
  grand_total: moneySchema,
  order: orderSchema,
});
export type Invoice = z.infer<typeof invoiceSchema>;
export const accessSchema = z.object({
  order_id: z.uuid(),
  code: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
export const settingsInputSchema = z.object({
  default_delivery_fee: moneySchema,
  pickup_instructions: z.string().max(2000),
  reservation_seconds: z.number().int().min(60).max(1800),
  zones: z
    .array(
      z.object({
        id: z.uuid().nullable(),
        name: z.string().trim().min(1).max(100),
        districts: z.array(z.string().trim().min(1).max(100)).min(1).max(25),
        fee: moneySchema,
        free_over: moneySchema.nullable(),
        is_active: z.boolean(),
      }),
    )
    .max(30),
});
export const notificationsSchema = z.object({
  unread: z.number().int(),
  notifications: z.array(
    z.object({
      id: z.uuid(),
      order_id: z.uuid(),
      order_number: z.string(),
      event_key: z.string(),
      created_at: z.string(),
      acknowledged_at: z.string().nullable(),
    }),
  ),
});
