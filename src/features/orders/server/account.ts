import "server-only";
import { z } from "zod";
import { requireUser } from "@/features/auth/server/guards";
import { AppError } from "@/lib/errors";
import { profileInputSchema } from "../profile";
import { CommerceError } from "@/features/commerce/server/security";
export async function accountData(page: number) {
  const { user, supabase } = await requireUser();
  z.number().int().min(1).max(10000).parse(page);
  const [profile, orders] = await Promise.all([
    supabase
      .from("customer_profiles")
      .select("full_name,phone")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("orders")
      .select(
        "id,order_number,order_status,payment_status,placed_at,grand_total::text",
        { count: "exact" },
      )
      .eq("user_id", user.id)
      .order("placed_at", { ascending: false })
      .order("id")
      .range((page - 1) * 12, page * 12 - 1),
  ]);
  if (profile.error || orders.error)
    throw new AppError(
      "UNAVAILABLE",
      "Your account could not be loaded. Please try again.",
    );
  return {
    email: user.email ?? "",
    profile: profile.data ?? {
      full_name:
        typeof user.user_metadata.full_name === "string"
          ? user.user_metadata.full_name
          : "",
      phone: "",
    },
    orders: orders.data,
    total: orders.count ?? 0,
  };
}
export async function saveProfile(raw: unknown) {
  const { user, supabase } = await requireUser({ redirect: false });
  const p = profileInputSchema.parse(raw);
  const r = await supabase.from("customer_profiles").upsert({
    user_id: user.id,
    full_name: p.full_name,
    phone: p.phone || null,
  });
  if (r.error)
    throw new CommerceError(
      "Your profile could not be saved. Please try again.",
      503,
    );
  return { saved: true };
}
