"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/features/auth/server/guards";
import { createPrivilegedClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/errors";
import {
  imageInputSchema,
  productInputSchema,
  taxonomyInputSchema,
  taxonomyKindSchema,
} from "../schemas";
import { mutationError } from "./mutation-error";

function refresh() {
  revalidatePath("/admin", "layout");
}

export async function saveProduct(input: unknown): Promise<ActionResult<{ id: string }>> {
  const { user } = await requireAdmin();
  const parsed = productInputSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check the product fields.",
      },
    };
  const { data, error } = await createPrivilegedClient().rpc("admin_save_product", {
    p_actor_id: user.id,
    p_payload: parsed.data,
  });
  if (error) return mutationError(error);
  refresh();
  return { ok: true, data: { id: data } };
}

export async function deleteProduct(
  id: string,
  revision: number,
): Promise<ActionResult<{ outcome: string }>> {
  const { user } = await requireAdmin();
  const parsed = z
    .object({ id: z.uuid(), revision: z.number().int().positive() })
    .parse({ id, revision });
  const { data, error } = await createPrivilegedClient().rpc("admin_delete_product", {
    p_actor_id: user.id,
    p_product_id: parsed.id,
    p_revision: parsed.revision,
  });
  if (error) return mutationError(error);
  await retryImageCleanup();
  refresh();
  return { ok: true, data: { outcome: data } };
}

export async function saveTaxonomy(
  kind: unknown,
  input: unknown,
  remove = false,
): Promise<ActionResult<{ id: string }>> {
  const { user } = await requireAdmin();
  const table = taxonomyKindSchema.parse(kind),
    parsed = taxonomyInputSchema.safeParse(input);
  if (!parsed.success || (table !== "sizes" && !parsed.data.slug))
    return { ok: false, error: { code: "VALIDATION", message: "Enter a name and a valid slug." } };
  const { data, error } = await createPrivilegedClient().rpc("admin_manage_taxonomy", {
    p_actor_id: user.id,
    p_kind: table,
    p_payload: parsed.data,
    p_delete: z.boolean().parse(remove),
  });
  if (error) return mutationError(error);
  refresh();
  return { ok: true, data: { id: data } };
}

export async function updateStock(input: unknown): Promise<ActionResult<null>> {
  const { user } = await requireAdmin();
  const parsed = z
    .object({
      id: z.uuid(),
      quantity: z.number().int().min(0).max(2147483647),
      stamp: z.iso.datetime({ offset: true }),
    })
    .safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Stock must be a non-negative whole number." },
    };
  const { error } = await createPrivilegedClient().rpc("admin_update_stock", {
    p_actor_id: user.id,
    p_variant_id: parsed.data.id,
    p_quantity: parsed.data.quantity,
    p_expected_updated_at: parsed.data.stamp,
  });
  if (error) return mutationError(error);
  refresh();
  return { ok: true, data: null };
}
export async function setLowStockThreshold(value: unknown): Promise<ActionResult<null>> {
  const { user } = await requireAdmin();
  const parsed = z.number().int().min(0).max(10000).safeParse(value);
  if (!parsed.success)
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Choose a whole number between 0 and 10,000." },
    };
  const { error } = await createPrivilegedClient().rpc("admin_set_low_stock_threshold", {
    p_actor_id: user.id,
    p_threshold: parsed.data,
  });
  if (error) return mutationError(error);
  refresh();
  return { ok: true, data: null };
}

export async function editImage(input: unknown, remove = false): Promise<ActionResult<null>> {
  const { user } = await requireAdmin();
  const parsed = imageInputSchema.parse(input);
  if (!parsed.image_id)
    return { ok: false, error: { code: "VALIDATION", message: "Select an existing image." } };
  const { error } = await createPrivilegedClient().rpc("admin_image_mutation", {
    p_actor_id: user.id,
    p_product_id: parsed.product_id,
    p_image_id: parsed.image_id,
    p_payload: parsed,
    p_delete: z.boolean().parse(remove),
  });
  if (error) return mutationError(error);
  await retryImageCleanup();
  refresh();
  return { ok: true, data: null };
}
export async function reorderImages(productId: string, ids: string[]): Promise<ActionResult<null>> {
  const { user } = await requireAdmin();
  const id = z.uuid().parse(productId),
    order = z.array(z.uuid()).max(1000).parse(ids);
  const { error } = await createPrivilegedClient().rpc("admin_image_mutation", {
    p_actor_id: user.id,
    p_product_id: id,
    p_image_id: "",
    p_payload: { order },
  });
  if (error) return mutationError(error);
  refresh();
  return { ok: true, data: null };
}

export async function retryImageCleanup(): Promise<ActionResult<{ pending: number }>> {
  const { user } = await requireAdmin();
  const client = createPrivilegedClient();
  const { data, error } = await client.rpc("admin_cleanup_jobs", { p_actor_id: user.id });
  if (error) return mutationError(error);
  const jobs = z.array(z.object({ id: z.uuid(), storage_path: z.string() })).parse(data);
  let pending = 0;
  for (const job of jobs) {
    const deletion = await client.storage.from("catalogue").remove([job.storage_path]);
    if (deletion.error) {
      pending++;
      continue;
    }
    const completed = await client.rpc("admin_cleanup_jobs", {
      p_actor_id: user.id,
      p_job_id: job.id,
      p_complete: true,
    });
    if (completed.error) pending++;
  }
  const remaining = await client.rpc("admin_catalogue_data", { p_actor_id: user.id });
  const count = z
    .object({ summary: z.object({ cleanup_pending: z.number() }) })
    .safeParse(remaining.data);
  refresh();
  return {
    ok: true,
    data: { pending: count.success ? count.data.summary.cleanup_pending : pending + 1 },
  };
}
