import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/features/auth/server/guards";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import { imageInputSchema } from "@/features/admin/schemas";
import { getAppOrigin } from "@/lib/env/server";
import { AppError } from "@/lib/errors";
import {
  MAX_IMAGE_BYTES,
  normalizeProductImage,
} from "@/features/admin/server/images";
import { retryImageCleanup } from "@/features/admin/server/actions";
import { mutationError } from "@/features/admin/server/mutation-error";

export const runtime = "nodejs";
export async function POST(request: Request) {
  let context: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    context = await requireAdmin({ redirect: false });
  } catch (error) {
    if (error instanceof AppError)
      return NextResponse.json(
        { error: error.message },
        { status: error.code === "UNAUTHENTICATED" ? 401 : 403 },
      );
    throw error;
  }
  const { user } = context;
  // Explicit origin protection for a cookie-authenticated route (not a server action).
  if (request.headers.get("origin") !== getAppOrigin())
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const reader = request.body?.getReader();
  if (!reader)
    return NextResponse.json({ error: "Choose an image." }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    length += chunk.value.length;
    if (length > MAX_IMAGE_BYTES + 65536) {
      await reader.cancel();
      return NextResponse.json(
        { error: "Image exceeds the 8 MB limit." },
        { status: 413 },
      );
    }
    chunks.push(chunk.value);
  }
  let form: FormData;
  try {
    form = await new Request(request.url, {
      method: "POST",
      headers: { "content-type": request.headers.get("content-type") ?? "" },
      body: Buffer.concat(chunks),
    }).formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid image upload." },
      { status: 400 },
    );
  }
  const parsed = imageInputSchema.safeParse({
    product_id: form.get("product_id"),
    image_id: form.get("image_id") || null,
    colour_id: form.get("colour_id") || null,
    alt_text: form.get("alt_text"),
    is_main: form.get("is_main") === "true",
    sort_order: Number(form.get("sort_order") ?? 0),
  });
  const file = form.get("file");
  if (!parsed.success || !(file instanceof File))
    return NextResponse.json(
      { error: "Choose an image, alt text and a valid product/colour." },
      { status: 400 },
    );
  let bytes: Buffer;
  try {
    bytes = await normalizeProductImage(file);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid image." },
      { status: 400 },
    );
  }
  const client = createPrivilegedClient();
  // Confirm the product/colour belongs to the request before creating an object.
  const product = await client
    .from("products")
    .select("id")
    .eq("id", parsed.data.product_id)
    .maybeSingle();
  if (product.error || !product.data)
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  if (parsed.data.colour_id) {
    const colour = await client
      .from("product_colours")
      .select("id")
      .eq("id", parsed.data.colour_id)
      .eq("product_id", parsed.data.product_id)
      .maybeSingle();
    if (colour.error || !colour.data)
      return NextResponse.json(
        { error: "This colour does not belong to the product." },
        { status: 400 },
      );
  }
  const path = `${parsed.data.product_id}/${crypto.randomUUID()}.webp`;
  const intent = await client.rpc("admin_queue_unused_image", {
    p_actor_id: user.id,
    p_storage_path: path,
  });
  if (intent.error)
    return NextResponse.json(
      { error: "The upload could not be registered safely. Please try again." },
      { status: 503 },
    );
  const upload = await client.storage
    .from("catalogue")
    .upload(path, bytes, { contentType: "image/webp", upsert: false });
  if (upload.error)
    return NextResponse.json(
      { error: "Storage could not accept the upload. Please try again." },
      { status: 503 },
    );
  const record = await client.rpc("admin_image_mutation", {
    p_actor_id: user.id,
    p_product_id: parsed.data.product_id,
    p_image_id: parsed.data.image_id ?? "",
    p_payload: { ...parsed.data, storage_path: path },
  });
  if (record.error) {
    await client.storage.from("catalogue").remove([path]);
    // The pre-registered intent remains available for retry if removal fails.
    const failure = await mutationError(record.error);
    return NextResponse.json(
      {
        error: !failure.ok
          ? failure.error.message
          : "Image could not be saved.",
      },
      { status: 400 },
    );
  }
  await retryImageCleanup();
  revalidatePath("/admin", "layout");
  return NextResponse.json(
    { id: record.data },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
