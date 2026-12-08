import "server-only";
import { z } from "zod";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { getAppOrigin } from "@/lib/env/server";
import { requireAdmin } from "@/features/auth/server/guards";
import { getConfiguredGateway } from "@/features/payments/server/registry";
import { initiatePayment } from "@/features/payments/server/processor";
import {
  cartMutationSchema,
  cartSchema,
  quoteInputSchema,
  quoteSchema,
  checkoutInputSchema,
  configurationSchema,
  orderSchema,
  accessSchema,
  invoiceSchema,
  settingsInputSchema,
  notificationsSchema,
} from "../contracts";
import {
  CommerceError,
  customerIdentity,
  identityArgs,
  orderCredentials,
  hashToken,
  newToken,
  setCartToken,
  setOrderToken,
  databaseFailure,
  rateLimit,
} from "./security";

export async function expireCheckouts() {
  const result = await createPrivilegedClient().rpc("commerce_expire");
  if (result.error) databaseFailure(result.error);
}
export async function readCart() {
  await expireCheckouts();
  const identity = await customerIdentity();
  const result = await createPrivilegedClient().rpc(
    "commerce_cart",
    identityArgs(identity),
  );
  if (result.error) databaseFailure(result.error);
  return {
    cart: result.data ? cartSchema.parse(result.data) : null,
    signedIn: !!identity.userId,
  };
}
export async function mutateCart(raw: unknown) {
  const input = cartMutationSchema.parse(raw),
    identity = await customerIdentity(),
    candidate = newToken();
  await expireCheckouts();
  const result = await createPrivilegedClient().rpc("commerce_mutate_cart", {
    ...identityArgs(identity),
    p_new_guest_hash: hashToken(candidate),
    p_action: input.action,
    p_quantity: input.quantity,
    ...(input.variant_id ? { p_variant_id: input.variant_id } : {}),
    ...(input.previous_variant_id
      ? { p_previous_variant_id: input.previous_variant_id }
      : {}),
  });
  if (result.error) databaseFailure(result.error);
  const data = z
    .object({ cart: cartSchema, rotated: z.boolean() })
    .parse(result.data);
  if (data.rotated || !identity.token) await setCartToken(candidate);
  return { cart: data.cart, signedIn: !!identity.userId };
}
export async function resumeBagOrder() {
  const identity = await customerIdentity(),
    { cart } = await readCart();
  if (!cart?.pending_order || !identity.token)
    throw new CommerceError("No pending order is available.", 404);
  const result = await createPrivilegedClient().rpc("commerce_order", {
    p_order_id: cart.pending_order,
    ...(identity.userId ? { p_user_id: identity.userId } : {}),
    p_token_hash: hashToken(identity.token),
  });
  if (result.error) databaseFailure(result.error);
  await setOrderToken(cart.pending_order, identity.token);
  return { url: `/orders/${cart.pending_order}` };
}
export async function commerceConfiguration() {
  const result = await createPrivilegedClient().rpc("commerce_configuration");
  if (result.error) databaseFailure(result.error);
  return {
    ...configurationSchema.parse(result.data),
    payment_available: !!getConfiguredGateway(),
  };
}
export async function quoteCart(raw: unknown) {
  const input = quoteInputSchema.parse(raw),
    identity = await customerIdentity(),
    { cart } = await readCart();
  if (!cart) throw new CommerceError("Your bag is empty.");
  const result = await createPrivilegedClient().rpc("commerce_quote", {
    ...identityArgs(identity),
    p_cart_id: cart.id,
    p_fulfilment: input.fulfilment,
    p_code: input.code,
  });
  if (result.error) databaseFailure(result.error);
  return quoteSchema.parse(result.data);
}
export async function placeOrder(raw: unknown) {
  const input = checkoutInputSchema.parse(raw),
    gateway = getConfiguredGateway();
  if (!gateway)
    throw new CommerceError(
      "Online payments are being prepared. No order or payment has been created.",
      503,
    );
  const identity = await customerIdentity(),
    { cart } = await readCart();
  if (!cart || !identity.token)
    throw new CommerceError("Reload your bag before checking out.", 409);
  await rateLimit(
    "checkout-customer",
    10,
    60,
    identity.userId ?? identity.guestHash ?? "",
  );
  const result = await createPrivilegedClient().rpc("commerce_checkout", {
    ...identityArgs(identity),
    p_cart_id: cart.id,
    p_checkout_key: input.checkout_key,
    p_expected_quote: input.quote_key,
    p_customer: {
      full_name: input.full_name,
      email: input.email,
      phone: input.phone,
    },
    p_fulfilment: {
      method: input.method,
      district: input.district,
      line1: input.line1,
      line2: input.line2,
      city: input.city,
      postal_code: input.postal_code,
      instructions: input.instructions,
    },
    p_code: input.code,
    p_provider: gateway.provider,
    p_order_token_hash: hashToken(identity.token),
  });
  if (result.error) databaseFailure(result.error);
  const order = orderSchema.parse(result.data);
  if (!identity.userId) await setOrderToken(order.id, identity.token);
  // Provider errors cannot undo committed order/hold snapshots. Unknown outcomes
  // retain the same idempotency key and are reconciled, never retried as new charges.
  await initiatePayment(gateway, order, getAppOrigin());
  return { order_id: order.id, url: `/orders/${order.id}` };
}
export async function readOrder(id: string) {
  z.uuid().parse(id);
  await expireCheckouts();
  const credentials = await orderCredentials(id),
    result = await createPrivilegedClient().rpc("commerce_order", {
      p_order_id: id,
      ...credentials.args,
    });
  if (result.error) databaseFailure(result.error);
  return {
    order: orderSchema.parse(result.data),
    accessCode: !credentials.identity.userId ? credentials.token : null,
  };
}
export async function restoreOrderAccess(raw: unknown) {
  const input = accessSchema.parse(raw),
    result = await createPrivilegedClient().rpc("commerce_order", {
      p_order_id: input.order_id,
      p_token_hash: hashToken(input.code),
    });
  if (result.error)
    throw new CommerceError(
      "Check the order ID and access code, then try again.",
      404,
    );
  await setOrderToken(input.order_id, input.code);
  return { url: `/orders/${input.order_id}` };
}
export async function cancelOrder(id: string) {
  z.uuid().parse(id);
  const credentials = await orderCredentials(id),
    result = await createPrivilegedClient().rpc("commerce_cancel_order", {
      p_order_id: id,
      ...credentials.args,
    });
  if (result.error) databaseFailure(result.error);
  return orderSchema.parse(result.data);
}
export async function readInvoice(id: string, admin = false) {
  z.uuid().parse(id);
  const credentials = await orderCredentials(id),
    actor = admin ? (await requireAdmin({ redirect: false })).user.id : null;
  const result = await createPrivilegedClient().rpc("commerce_invoice", {
    p_order_id: id,
    ...(actor ? { p_admin_id: actor } : credentials.args),
  });
  if (result.error) databaseFailure(result.error);
  return invoiceSchema.parse(result.data);
}
export async function adminOrders(
  input: { id?: string; page?: number; search?: string } = {},
) {
  const { user } = await requireAdmin({ redirect: false });
  const result = await createPrivilegedClient().rpc("admin_commerce_orders", {
    p_actor_id: user.id,
    ...(input.id ? { p_order_id: z.uuid().parse(input.id) } : {}),
    p_page: z
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(input.page ?? 1),
    p_search: z
      .string()
      .max(100)
      .parse(input.search ?? ""),
  });
  if (result.error) databaseFailure(result.error);
  return input.id
    ? orderSchema.nullable().parse(result.data)
    : z
        .object({ total: z.number(), orders: z.array(orderSchema) })
        .parse(result.data);
}
export async function adminOrderStatus(raw: unknown) {
  const { user } = await requireAdmin({ redirect: false }),
    input = z
      .object({
        id: z.uuid(),
        status: z.enum([
          "confirmed",
          "rejected",
          "processing",
          "dispatched",
          "delivered",
          "completed",
          "cancelled",
        ]),
      })
      .parse(raw);
  const result = await createPrivilegedClient().rpc("admin_commerce_status", {
    p_actor_id: user.id,
    p_order_id: input.id,
    p_status: input.status,
  });
  if (result.error) databaseFailure(result.error);
  return orderSchema.parse(result.data);
}
export async function adminCommerceSettings(raw?: unknown) {
  const { user } = await requireAdmin({ redirect: false });
  const settings = raw === undefined ? null : settingsInputSchema.parse(raw);
  const result = await createPrivilegedClient().rpc("admin_commerce_settings", {
    p_actor_id: user.id,
    ...(settings ? { p_settings: settings } : {}),
  });
  if (result.error) databaseFailure(result.error);
  return result.data;
}
export async function adminNotifications(raw?: unknown) {
  const { user } = await requireAdmin({ redirect: false });
  const id = raw ? z.object({ id: z.uuid() }).parse(raw).id : null;
  const result = await createPrivilegedClient().rpc(
    "admin_commerce_notifications",
    { p_actor_id: user.id, ...(id ? { p_ack_id: id } : {}) },
  );
  if (result.error) databaseFailure(result.error);
  return notificationsSchema.parse(result.data);
}
