import { getGateway } from "@/features/payments/server/registry";
import { applyVerifiedWebhook } from "@/features/payments/server/processor";
import { CommerceError, rateLimit } from "@/features/commerce/server/security";
import {
  commerceResponse,
  commerceError,
} from "@/features/commerce/server/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    await rateLimit("payment-webhook", 600);
    const gateway = getGateway((await params).provider);
    if (!gateway)
      return commerceResponse(
        { error: "Payment provider not available." },
        404,
      );
    const reader = request.body?.getReader();
    if (!reader) throw new CommerceError("Invalid payment event.");
    let length = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > 65536) {
        await reader.cancel();
        throw new CommerceError("Payment event too large.", 413);
      }
      chunks.push(part.value);
    }
    await applyVerifiedWebhook(gateway, Buffer.concat(chunks), request.headers);
    return commerceResponse({ received: true });
  } catch (error) {
    return commerceError(error);
  }
}
