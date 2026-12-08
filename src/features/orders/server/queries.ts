import "server-only";
import { z } from "zod";
import { requireUser } from "@/features/auth/server/guards";
import { AppError } from "@/lib/errors";

/** A session-bound read; explicit owner filtering complements, rather than replaces, RLS. */
export async function getCustomerOrder(orderId: string) {
  const id = z.uuid().parse(orderId);
  const { user, supabase } = await requireUser();
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, order_number, order_status, payment_status, currency, placed_at",
    )
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error)
    throw new AppError("UNAVAILABLE", "The order is temporarily unavailable.");
  return data;
}
