import { publicSupabaseEnvSchema } from "@/lib/env/schema";

export function getPublicSupabaseEnv() {
  const result = publicSupabaseEnvSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  });
  if (!result.success) throw new Error("Supabase is not configured. See .env.example.");
  return result.data;
}

export function isSupabaseConfigured() {
  try { getPublicSupabaseEnv(); return true; } catch { return false; }
}
