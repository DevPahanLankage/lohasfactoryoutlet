import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { moneySchema } from "@/lib/money";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { CommerceError } from "@/features/commerce/server/security";
import type { CommerceOrder } from "@/features/commerce/contracts";
import type { PaymentGateway } from "../contracts";

const eventSchema = z.object({
  provider: z.string().min(1).max(100),
  eventId: z.string().min(1).max(200),
  providerReference: z.string().min(1).max(200),
  orderId: z.uuid(),
  amount: moneySchema,
  currency: z.literal("LKR"),
  status: z.enum(["succeeded", "failed", "refunded"]),
  refundReference: z.string().min(1).max(200).optional(),
  refundAmount: moneySchema.optional(),
});
export function safePaymentRedirect(value: string, origins: readonly string[]) {
  const parsed = z.url().safeParse(value);
  if (!parsed.success)
    throw new CommerceError(
      "The payment service returned an invalid destination.",
      503,
    );
  const url = new URL(parsed.data);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !origins.includes(url.origin) ||
    value.length > 2048
  )
    throw new CommerceError(
      "The payment service returned an invalid destination.",
      503,
    );
  return url.href;
}
export async function initiatePayment(
  gateway: PaymentGateway,
  order: CommerceOrder,
  origin: string,
  client = createPrivilegedClient(),
) {
  const claim = await client.rpc("commerce_payment_attempt", {
    p_order_id: order.id,
    p_provider: gateway.provider,
    p_operation: "claim",
  });
  if (claim.error) return { pending: true };
  const data = z
    .object({
      claimed: z.boolean(),
      amount: moneySchema.optional(),
      idempotency_key: z.uuid().optional(),
    })
    .safeParse(claim.data);
  if (!data.success || !data.data.claimed) return { pending: true };
  try {
    const result = await gateway.createPayment({
      orderId: order.id,
      amount: data.data.amount!,
      currency: "LKR",
      idempotencyKey: data.data.idempotency_key!,
      returnUrl: `${origin}/payments/return?order=${order.id}`,
    });
    const reference = z
        .string()
        .min(1)
        .max(200)
        .parse(result.providerReference),
      redirect = safePaymentRedirect(
        result.redirectUrl,
        gateway.checkoutOrigins,
      );
    const attached = await client.rpc("commerce_payment_attempt", {
      p_order_id: order.id,
      p_provider: gateway.provider,
      p_operation: "attach",
      p_reference: reference,
      p_redirect_url: redirect,
    });
    return { pending: !!attached.error };
  } catch {
    // Unknown external outcome: preserve the attempt/key and active hold until
    // expiry. Never convert a network timeout into a fabricated payment failure.
    await client.rpc("commerce_payment_attempt", {
      p_order_id: order.id,
      p_provider: gateway.provider,
      p_operation: "uncertain",
    });
    return { pending: true };
  }
}
export async function applyVerifiedWebhook(
  gateway: PaymentGateway,
  rawBody: Uint8Array,
  headers: Headers,
  client = createPrivilegedClient(),
) {
  let event: z.infer<typeof eventSchema>;
  try {
    event = eventSchema.parse(
      await gateway.verifyWebhook({ rawBody, headers }),
    );
    if (event.provider !== gateway.provider)
      throw new Error("Provider mismatch");
  } catch {
    throw new CommerceError("Payment verification failed.", 401);
  }
  const result = await client.rpc("commerce_payment_event", {
    p_event: event,
    p_payload_sha256: createHash("sha256").update(rawBody).digest("hex"),
  });
  if (result.error) {
    if (
      [
        "PAYMENT_MISMATCH",
        "PAYMENT_REPLAY",
        "INVALID_REFUND",
        "REFUND_EXCEEDS_CAPTURE",
        "INVALID_PAYMENT_EVENT",
      ].some((code) => result.error.message.includes(code))
    )
      throw new CommerceError("The payment event could not be accepted.", 400);
    throw new CommerceError(
      "Payment processing is temporarily unavailable.",
      503,
    );
  }
  return result.data;
}
