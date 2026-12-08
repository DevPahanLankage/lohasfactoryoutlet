import { z } from "zod";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { getPublicSupabaseEnv } from "@/lib/env/public";
import { optimizedMedia } from "@/features/catalogue/server/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  const { kind, id } = await params,
    url = new URL(request.url);
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const width = Number(url.searchParams.get("w") ?? 640);
  if (
    !z.uuid().safeParse(id).success ||
    !["product", "banner"].includes(kind) ||
    ![320, 640, 960, 1440].includes(width) ||
    [...url.searchParams.keys()].some((k) => k !== "w")
  )
    return new Response("Image not found.", { status: 404, headers });
  try {
    // Never accept storage paths, bucket names or signed URLs from the request.
    const { data, error } = await createPrivilegedClient().rpc(
      "storefront_image",
      { p_id: id, p_kind: kind },
    );
    const image = z
      .object({
        path: z
          .string()
          .min(1)
          .max(1024)
          .refine(
            (p) =>
              !p.startsWith("/") &&
              !p.includes("..") &&
              !/[\\\u0000-\u001f]/.test(p),
          ),
      })
      .safeParse(data);
    if (error)
      return new Response("Image unavailable.", { status: 503, headers });
    if (!image.success)
      return new Response("Image not found.", { status: 404, headers });
    const body = await optimizedMedia(
      getPublicSupabaseEnv().url,
      image.data.path,
      width,
    );
    return new Response(Buffer.from(body, "base64"), {
      headers: { ...headers, "Content-Type": "image/webp" },
    });
  } catch {
    return new Response("Image unavailable.", { status: 503, headers });
  }
}
