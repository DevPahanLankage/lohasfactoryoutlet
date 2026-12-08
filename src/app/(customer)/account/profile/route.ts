import { saveProfile } from "@/features/orders/server/account";
import {
  requireSameOrigin,
  rateLimit,
  requestJson,
} from "@/features/commerce/server/security";
import {
  commerceResponse,
  commerceError,
} from "@/features/commerce/server/http";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await rateLimit("account-profile", 30);
    return commerceResponse(await saveProfile(await requestJson(request)));
  } catch (e) {
    return commerceError(e);
  }
}
