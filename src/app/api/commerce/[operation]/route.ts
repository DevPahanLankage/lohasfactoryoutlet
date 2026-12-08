import {
  readCart,
  mutateCart,
  commerceConfiguration,
  quoteCart,
  placeOrder,
  restoreOrderAccess,
  resumeBagOrder,
} from "@/features/commerce/server/services";
import {
  CommerceError,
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
export async function GET(_request: Request, { params }: Context) {
  try {
    const { operation } = await params;
    await rateLimit("commerce-read", 400);
    if (operation === "cart") return commerceResponse(await readCart());
    if (operation === "configuration")
      return commerceResponse(await commerceConfiguration());
    return commerceResponse({ error: "Not found." }, 404);
  } catch (e) {
    return commerceError(e);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    requireSameOrigin(request);
    const { operation } = await params;
    await rateLimit(
      operation === "access" ? "order-access" : "commerce-write",
      operation === "access" ? 10 : 100,
    );
    const input = await requestJson(request);
    if (operation === "cart") return commerceResponse(await mutateCart(input));
    if (operation === "resume") return commerceResponse(await resumeBagOrder());
    if (operation === "quote") return commerceResponse(await quoteCart(input));
    if (operation === "checkout")
      return commerceResponse(await placeOrder(input));
    if (operation === "access")
      return commerceResponse(await restoreOrderAccess(input));
    throw new CommerceError("Not found.", 404);
  } catch (e) {
    return commerceError(e);
  }
}
