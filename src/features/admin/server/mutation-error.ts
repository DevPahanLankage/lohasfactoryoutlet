import "server-only";
import type { ActionResult } from "@/lib/errors";

const messages: Record<string, string> = {
  STALE_PRODUCT: "This product changed in another session. Reload before saving.",
  STALE_STOCK: "Stock changed since this page loaded. Refresh and try again.",
  VARIANT_REFERENCED:
    "A variant has stock, a cart, reservation or order reference. Keep it, or set unused stock to zero first.",
  VARIANT_IDENTITY:
    "Existing variants cannot be reassigned to another colour or size. Remove an unused variant and create a new one.",
  ACTIVE_RESERVATION: "An active reservation prevents this change.",
  PUBLISH_INCOMPLETE:
    "Save a draft, add at least one active colour-size variant and upload an image before publishing.",
  CATEGORY_CYCLE: "A category cannot be its own ancestor.",
  TAXONOMY_REFERENCED:
    "This category is assigned to products. Remove the assignments or deactivate it.",
  LAST_PUBLISHED_IMAGE: "Unpublish this product before removing its last image.",
  NOT_FOUND: "This record no longer exists.",
  ADMIN_REQUIRED: "Administrator access is required.",
};
export function mutationError(error: { code?: string; message: string }): ActionResult<never> {
  const message =
    messages[error.message] ??
    (error.code === "23505"
      ? "That slug, colour, size combination or SKU already exists."
      : error.code === "23503"
        ? "This record is still in use. Remove its references or deactivate it."
        : error.message.includes("active reservations")
          ? "Stock cannot be reduced below the reserved quantity."
          : "The change could not be saved. Check the entered values and try again.");
  return { ok: false, error: { code: "VALIDATION", message } };
}
