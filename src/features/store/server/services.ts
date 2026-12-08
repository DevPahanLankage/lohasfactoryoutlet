import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAdmin } from "@/features/auth/server/guards";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import {
  normalizeProductImage,
  MAX_IMAGE_BYTES,
} from "@/features/admin/server/images";
import { retryImageCleanup } from "@/features/admin/server/actions";
import { CommerceError } from "@/features/commerce/server/security";
import {
  storeDataSchema,
  promotionInputSchema,
  sectionInputSchema,
  bannerInputSchema,
  businessInputSchema,
  orderIdsSchema,
} from "../contracts";
import type { Json } from "@/types/database";
import { defaultHomeSections } from "../homepage";

function failure(error: { code?: string; message?: string } | null): never {
  const messages: Record<string, string> = {
    STALE_CONTENT:
      "This record changed in another session. Reload before saving.",
    BANNER_IMAGE_REQUIRED: "Upload an image before activating this banner.",
    INVALID_PRODUCTS: "An assigned product or brand no longer exists.",
    UPLOAD_EXPIRED: "The upload expired. Please try again.",
    INVALID_PROMOTION: "Check the discount and promotion rules.",
    DEACTIVATE_PROMOTION: "Deactivate promotions to retain their history.",
  };
  const key = Object.keys(messages).find((k) => error?.message?.includes(k));
  throw new CommerceError(
    key
      ? messages[key]!
      : error?.code === "23505"
        ? "That code or section key already exists."
        : "The change could not be saved. Check the entered values and try again.",
    key === "STALE_CONTENT" ? 409 : 400,
  );
}
export async function getAdminStore() {
  const { user } = await requireAdmin({ redirect: false });
  const r = await createPrivilegedClient().rpc("admin_store_data", {
    p_actor_id: user.id,
  });
  if (r.error) failure(r.error);
  return storeDataSchema.parse(r.data);
}
export async function saveStoreContent(
  kind: string,
  raw: unknown,
  remove = false,
) {
  const { user } = await requireAdmin({ redirect: false });
  if (kind === "homepage_defaults") {
    if (remove)
      throw new CommerceError("This operation cannot delete sections.");
    const sections = defaultHomeSections.map((s, i) =>
      sectionInputSchema.parse({
        ...s,
        id: randomUUID(),
        sort_order: i,
        is_active: true,
      }),
    );
    const r = await createPrivilegedClient().rpc("admin_homepage_defaults", {
      p_actor_id: user.id,
      p_sections: sections as Json,
    });
    if (r.error) {
      if (r.error.message.includes("HOMEPAGE_CONFIGURED"))
        throw new CommerceError(
          "Homepage sections already exist. Reload to edit them.",
          409,
        );
      failure(r.error);
    }
    return { id: null };
  }
  const schema =
    kind === "promotion"
      ? promotionInputSchema
      : kind === "section"
        ? sectionInputSchema
        : kind === "banner"
          ? bannerInputSchema
          : kind === "settings"
            ? businessInputSchema
            : kind === "section_order" || kind === "banner_order"
              ? orderIdsSchema
              : null;
  if (!schema) throw new CommerceError("Unknown content operation.", 404);
  if (remove && !["banner", "section"].includes(kind))
    throw new CommerceError("This record can only be deactivated.");
  const payload = schema.parse(raw);
  const r = await createPrivilegedClient().rpc("admin_store_mutation", {
    p_actor_id: user.id,
    p_kind: kind,
    p_payload: payload as Json,
    p_delete: remove,
  });
  if (r.error) failure(r.error);
  if (kind === "banner") await retryImageCleanup();
  return { id: r.data };
}
export async function uploadBanner(id: string, file: File) {
  const { user } = await requireAdmin({ redirect: false });
  z.uuid().parse(id);
  if (file.size > MAX_IMAGE_BYTES)
    throw new CommerceError("Use an image up to 8 MB.", 413);
  let bytes: Buffer;
  try {
    bytes = await normalizeProductImage(file);
  } catch (e) {
    throw new CommerceError(e instanceof Error ? e.message : "Invalid image.");
  }
  const path = `${id}/${randomUUID()}.webp`,
    client = createPrivilegedClient();
  const intent = await client.rpc("admin_banner_asset", {
    p_actor_id: user.id,
    p_banner_id: id,
    p_storage_path: path,
  });
  if (intent.error) failure(intent.error);
  const uploaded = await client.storage
    .from("catalogue")
    .upload(path, bytes, { contentType: "image/webp", upsert: false });
  if (uploaded.error)
    throw new CommerceError("Image upload failed. Please retry.", 503);
  const attached = await client.rpc("admin_banner_asset", {
    p_actor_id: user.id,
    p_banner_id: id,
    p_storage_path: path,
    p_attach: true,
  });
  if (attached.error) failure(attached.error); // intent remains durable if a save/process fails
  await retryImageCleanup();
  return { uploaded: true };
}
export async function bannerPreview(id: string) {
  await requireAdmin({ redirect: false });
  z.uuid().parse(id);
  const client = createPrivilegedClient(),
    record = await client
      .from("banners")
      .select("storage_path")
      .eq("id", id)
      .maybeSingle();
  if (record.error || !record.data?.storage_path)
    throw new CommerceError("Image unavailable.", 404);
  const r = await client.storage
    .from("catalogue")
    .download(record.data.storage_path);
  if (r.error || !r.data) throw new CommerceError("Image unavailable.", 404);
  return new Uint8Array(await r.data.arrayBuffer());
}
