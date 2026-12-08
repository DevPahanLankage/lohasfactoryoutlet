import "server-only";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env/public";
import { AppError } from "@/lib/errors";

export async function requireUser(options: { redirect?: boolean } = {}) {
  if (!isSupabaseConfigured()) {
    if (options.redirect === false)
      throw new AppError("UNAUTHENTICATED", "Sign in is required.");
    redirect("/login");
  }
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    if (options.redirect === false)
      throw new AppError("UNAUTHENTICATED", "Sign in is required.");
    redirect("/login");
  }
  return { user, supabase };
}

export async function requireAdmin(options: { redirect?: boolean } = {}) {
  const context = await requireUser(options);
  const { data, error } = await context.supabase.rpc("is_admin");
  if (error || !data)
    throw new AppError("FORBIDDEN", "Administrator access is required.");
  return context;
}

/** Translate the service's authorization failure to a non-disclosing page response. */
export async function requireAdminPage() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AppError && error.code === "FORBIDDEN") notFound();
    throw error;
  }
}
