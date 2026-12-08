import "server-only";
import { z } from "zod";
import { supabaseSecretSchema } from "@/lib/env/schema";

export function getAppOrigin() {
  const result = z.url().safeParse(process.env.APP_URL);
  if (!result.success)
    throw new Error("APP_URL must be configured with the canonical application URL.");
  const url = new URL(result.data);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("Invalid APP_URL.");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:" && !loopback)
    throw new Error("Production APP_URL must use HTTPS.");
  return url.origin;
}

export function getSupabaseSecret() {
  const result = supabaseSecretSchema.safeParse(process.env.SUPABASE_SECRET_KEY);
  if (!result.success)
    throw new Error("A valid server-only Supabase secret is required for this operation.");
  return result.data;
}
