import { readOrder, cancelOrder } from "@/features/commerce/server/services";
import {
  rateLimit,
  requireSameOrigin,
} from "@/features/commerce/server/security";
import {
  commerceResponse,
  commerceError,
} from "@/features/commerce/server/http";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  try {
    await rateLimit("order-status", 120);
    return commerceResponse({
      order: (await readOrder((await params).id)).order,
    });
  } catch (e) {
    return commerceError(e);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    requireSameOrigin(request);
    await rateLimit("order-cancel", 20);
    return commerceResponse({ order: await cancelOrder((await params).id) });
  } catch (e) {
    return commerceError(e);
  }
}
