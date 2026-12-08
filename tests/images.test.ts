import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { normalizeProductImage, MAX_IMAGE_BYTES } from "../src/features/admin/server/images";

test("image uploads decode, normalize to WebP and cap dimensions", async () => {
  const bytes = await sharp({
    create: { width: 3000, height: 100, channels: 3, background: "#22382b" },
  })
    .png()
    .toBuffer();
  const result = await normalizeProductImage(
    new File([new Uint8Array(bytes)], "product.png", { type: "image/png" }),
  );
  const metadata = await sharp(result).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 2400);
  assert.equal(metadata.exif, undefined);
});
test("image validation rejects spoofed bytes, mismatched extensions and oversize uploads", async () => {
  await assert.rejects(
    normalizeProductImage(new File(["not an image"], "test.png", { type: "image/png" })),
    /could not be decoded/,
  );
  await assert.rejects(
    normalizeProductImage(new File(["<svg></svg>"], "test.svg", { type: "image/svg+xml" })),
    /matching file extension/,
  );
  await assert.rejects(
    normalizeProductImage(new File(["test"], "test.jpg", { type: "image/png" })),
    /matching file extension/,
  );
  await assert.rejects(
    normalizeProductImage(
      new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "large.png", { type: "image/png" }),
    ),
    /8 MB/,
  );
});
