import "server-only";
import sharp from "sharp";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const formats: Record<string, { extensions: string[]; format: string }> = {
  "image/jpeg": { extensions: ["jpg", "jpeg"], format: "jpeg" },
  "image/png": { extensions: ["png"], format: "png" },
  "image/webp": { extensions: ["webp"], format: "webp" },
  "image/avif": { extensions: ["avif"], format: "heif" },
};
export async function normalizeProductImage(file: File) {
  const expected = formats[file.type],
    extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  if (
    !expected ||
    !expected.extensions.includes(extension) ||
    file.size < 1 ||
    file.size > MAX_IMAGE_BYTES
  )
    throw new Error(
      "Use a JPEG, PNG, WebP or AVIF image up to 8 MB with a matching file extension.",
    );
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const decoder = sharp(bytes, { limitInputPixels: 40000000, animated: false, failOn: "error" });
    const metadata = await decoder.metadata();
    if (
      metadata.format !== expected.format ||
      !metadata.width ||
      !metadata.height ||
      (metadata.pages ?? 1) > 1
    )
      throw new Error("Invalid image.");
    // Decode and re-encode: strip metadata/active content and cap image dimensions.
    return await decoder
      .rotate()
      .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new Error("This file could not be decoded as a supported, non-animated image.");
  }
}
