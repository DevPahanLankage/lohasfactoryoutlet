import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { getAppOrigin } from "@/lib/env/server";

export class CommerceError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const hashToken = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
export async function customerIdentity() {
  const jar = await cookies(),
    raw = jar.get("lohas_cart")?.value;
  const token = raw && tokenPattern.test(raw) ? raw : null;
  let userId: string | null = null;
  if (
    jar
      .getAll()
      .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"))
  ) {
    const result = await (await createClient()).auth.getUser();
    if (!result.error && result.data.user) userId = result.data.user.id;
  }
  return { userId, token, guestHash: token ? hashToken(token) : null };
}
export function identityArgs(
  identity: Awaited<ReturnType<typeof customerIdentity>>,
) {
  return {
    ...(identity.userId ? { p_user_id: identity.userId } : {}),
    ...(identity.guestHash ? { p_guest_hash: identity.guestHash } : {}),
  };
}
export async function setCartToken(token: string) {
  (await cookies()).set("lohas_cart", token, {
    httpOnly: true,
    secure: getAppOrigin().startsWith("https:"),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
export async function setOrderToken(id: string, token: string) {
  (await cookies()).set(`lohas_order_${id}`, token, {
    httpOnly: true,
    secure: getAppOrigin().startsWith("https:"),
    sameSite: "lax",
    path: `/orders/${id}`,
    maxAge: 60 * 60 * 24 * 180,
  });
}
export async function orderCredentials(id: string) {
  const identity = await customerIdentity(),
    token = (await cookies()).get(`lohas_order_${id}`)?.value;
  return {
    identity,
    token: token && tokenPattern.test(token) ? token : null,
    args: {
      ...(identity.userId ? { p_user_id: identity.userId } : {}),
      ...(token && tokenPattern.test(token)
        ? { p_token_hash: hashToken(token) }
        : {}),
    },
  };
}
export async function rateLimit(
  scope: string,
  limit = 60,
  seconds = 60,
  identity = "",
) {
  const incoming = await headers();
  let address = "shared-public-boundary";
  if (
    process.env.VERCEL === "1" ||
    process.env.TRUST_PROXY_HEADERS === "true"
  ) {
    const candidate =
      (incoming.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
    if (isIP(candidate)) address = candidate;
  }
  const { data, error } = await createPrivilegedClient().rpc(
    "commerce_rate_limit",
    {
      p_scope: scope,
      p_key_hash: hashToken(`${scope}:${address}:${identity}`),
      p_limit: limit,
      p_seconds: seconds,
    },
  );
  if (error)
    throw new CommerceError("This service is temporarily unavailable.", 503);
  if (!data)
    throw new CommerceError(
      "Too many attempts. Please wait a moment and try again.",
      429,
    );
}
export function requireSameOrigin(request: Request) {
  if (request.headers.get("origin") !== getAppOrigin())
    throw new CommerceError("This request could not be verified.", 403);
}
export async function requestJson(request: Request, maxBytes = 32768) {
  const reader = request.body?.getReader();
  if (!reader) throw new CommerceError("Enter the required details.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.length;
    if (length > maxBytes) {
      await reader.cancel();
      throw new CommerceError("This request is too large.", 413);
    }
    chunks.push(part.value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new CommerceError("The request could not be read.");
  }
}
const messages: Record<string, string> = {
  ACCESS_DENIED: "This record is not available.",
  CART_LOCKED:
    "This bag has a pending order. Cancel it or finish payment before editing.",
  VARIANT_UNAVAILABLE: "This colour and size is no longer available.",
  INSUFFICIENT_STOCK:
    "There is not enough available stock. Review the quantity.",
  CART_LIMIT: "A bag can contain up to 50 different variants.",
  EMPTY_CART: "Your bag is empty.",
  CART_REVIEW_REQUIRED:
    "Your bag changed. Review stock and accept current prices before continuing.",
  QUOTE_CHANGED:
    "Your total or availability changed. Review the updated order before continuing.",
  INVALID_PROMOTION: "This promotion is not valid for this bag.",
  PROMOTION_EXHAUSTED: "This promotion is no longer available.",
  INVALID_ADDRESS: "Enter a complete delivery address.",
  INVALID_CUSTOMER: "Check your name, email and phone number.",
  PAYMENT_CLOSED: "This payment attempt has closed. Check your order status.",
  PAYMENT_NOT_VERIFIED:
    "Payment must be verified before fulfilment can progress.",
  CANCELLATION_NOT_ALLOWED: "This order cannot be cancelled here.",
  STATUS_TRANSITION_NOT_ALLOWED: "This status change is not permitted.",
  INVOICE_NOT_AVAILABLE: "A paid invoice is not available for this order.",
  IDEMPOTENCY_CONFLICT: "This checkout attempt belongs to another bag.",
  INVALID_TOTAL: "This order total cannot be processed. Contact the store.",
};
export function databaseFailure(
  error: { message?: string; code?: string } | null,
): never {
  const code = Object.keys(messages).find((k) => error?.message?.includes(k));
  throw new CommerceError(
    code
      ? messages[code]!
      : "We couldn’t complete this request. Please try again.",
    code === "ACCESS_DENIED" ? 404 : code ? 409 : 503,
  );
}
