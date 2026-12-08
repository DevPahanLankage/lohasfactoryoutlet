import { requireAdmin } from "@/features/auth/server/guards";
import {
  rateLimit,
  requireSameOrigin,
  requestJson,
  CommerceError,
} from "@/features/commerce/server/security";
import {
  commerceResponse,
  commerceError,
} from "@/features/commerce/server/http";
import {
  getAdminStore,
  saveStoreContent,
  uploadBanner,
} from "@/features/store/server/services";
type Context = { params: Promise<{ operation: string }> };
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: Context) {
  try {
    await requireAdmin({ redirect: false });
    await rateLimit("admin-store-read", 300);
    if ((await params).operation !== "data")
      return commerceResponse({ error: "Not found." }, 404);
    return commerceResponse(await getAdminStore());
  } catch (e) {
    return commerceError(e);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    await requireAdmin({ redirect: false });
    requireSameOrigin(request);
    await rateLimit("admin-store-write", 100);
    const { operation } = await params;
    if (operation === "upload") {
      // Stream limit before multipart parsing; normalize/decode inside the guarded service.
      const reader = request.body?.getReader();
      if (!reader) throw new CommerceError("Choose an image.");
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.length;
        if (size > 8 * 1024 * 1024 + 32768) {
          await reader.cancel();
          throw new CommerceError("Use an image up to 8 MB.", 413);
        }
        chunks.push(part.value);
      }
      const form = await new Request(request.url, {
        method: "POST",
        headers: { "Content-Type": request.headers.get("content-type") ?? "" },
        body: Buffer.concat(chunks),
      }).formData();
      const file = form.get("image");
      if (!(file instanceof File)) throw new CommerceError("Choose an image.");
      return commerceResponse(
        await uploadBanner(String(form.get("id") ?? ""), file),
      );
    }
    const raw = await requestJson(request, 65536);
    const input = raw as { payload?: unknown; remove?: unknown };
    if (
      typeof input.remove !== "undefined" &&
      typeof input.remove !== "boolean"
    )
      throw new CommerceError("Invalid operation.");
    return commerceResponse(
      await saveStoreContent(operation, input.payload, input.remove === true),
    );
  } catch (e) {
    return commerceError(e);
  }
}
