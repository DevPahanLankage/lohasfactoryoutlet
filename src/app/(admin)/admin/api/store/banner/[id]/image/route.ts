import { bannerPreview } from "@/features/store/server/services";
import { commerceError, privateHeaders } from "@/features/commerce/server/http";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    return new Response(await bannerPreview((await params).id), {
      headers: { ...privateHeaders, "Content-Type": "image/webp" },
    });
  } catch (e) {
    return commerceError(e);
  }
}
