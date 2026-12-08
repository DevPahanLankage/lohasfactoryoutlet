import {
  adminOrders,
  adminOrderStatus,
  adminCommerceSettings,
  adminNotifications,
} from "@/features/commerce/server/services";
import { requireAdmin } from "@/features/auth/server/guards";
import {
  rateLimit,
  requireSameOrigin,
  requestJson,
} from "@/features/commerce/server/security";
import {
  commerceResponse,
  commerceError,
} from "@/features/commerce/server/http";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ operation: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    await requireAdmin({ redirect: false });
    await rateLimit("admin-commerce-read", 400);
    const { operation } = await params,
      u = new URL(request.url);
    if (operation === "orders")
      return commerceResponse(
        await adminOrders({
          ...(u.searchParams.get("id")
            ? { id: u.searchParams.get("id")! }
            : {}),
          page: Number(u.searchParams.get("page") ?? 1),
          search: u.searchParams.get("search") ?? "",
        }),
      );
    if (operation === "settings")
      return commerceResponse(await adminCommerceSettings());
    if (operation === "notifications")
      return commerceResponse(await adminNotifications());
    return commerceResponse({ error: "Not found." }, 404);
  } catch (e) {
    return commerceError(e);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    await requireAdmin({ redirect: false });
    requireSameOrigin(request);
    await rateLimit("admin-commerce-write", 100);
    const { operation } = await params,
      input = await requestJson(request);
    if (operation === "status")
      return commerceResponse(await adminOrderStatus(input));
    if (operation === "settings")
      return commerceResponse(await adminCommerceSettings(input));
    if (operation === "notifications")
      return commerceResponse(await adminNotifications(input));
    return commerceResponse({ error: "Not found." }, 404);
  } catch (e) {
    return commerceError(e);
  }
}
