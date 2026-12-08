import "server-only";
import { unstable_cache } from "next/cache";
import sharp from "sharp";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { getPublicSupabaseEnv } from "@/lib/env/public";

/** Called only after a live publication/association check. Key includes project,
 * immutable object path and bounded width. Never caches authorization. */
export const optimizedMedia = unstable_cache(
  async (project: string, path: string, width: number) => {
    if (project !== getPublicSupabaseEnv().url)
      throw new Error("Media configuration changed.");
    const result = await createPrivilegedClient()
      .storage.from("catalogue")
      .createSignedUrl(path, 120);
    if (result.error || !result.data) throw new Error("Image unavailable.");
    const response = await fetch(result.data.signedUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok || !response.body) throw new Error("Image unavailable.");
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > 10485760) {
        await reader.cancel();
        throw new Error("Image unavailable.");
      }
      chunks.push(part.value);
    }
    const bytes = await sharp(Buffer.concat(chunks), {
      limitInputPixels: 40000000,
    })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    return bytes.toString("base64");
  },
  ["published-catalogue-media-v1"],
  { revalidate: 300 },
);
