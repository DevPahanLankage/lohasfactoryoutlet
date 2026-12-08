import { z } from "zod";

function legacyKeyRole(key: string): string | null {
  try {
    const payload = key.split(".")[1];
    if (!payload) return null;
    const parsed: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (typeof parsed !== "object" || parsed === null || !("role" in parsed)) return null;
    return typeof parsed.role === "string" ? parsed.role : null;
  } catch { return null; }
}

export const publicSupabaseEnvSchema = z.object({
  url: z.url().refine((value) => {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (url.protocol === "https:" || (local && url.protocol === "http:")) &&
      !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  }, "Use the Supabase project origin; remote URLs require HTTPS."),
  key: z.string().min(1).refine((value) =>
    value.startsWith("sb_publishable_") || legacyKeyRole(value) === "anon",
  "The public Supabase key must be publishable or legacy anon, never privileged.")
});

// This checks configuration shape only. Supabase verifies the actual key.
export const supabaseSecretSchema = z.string().min(1).refine((value) =>
  value.startsWith("sb_secret_") || legacyKeyRole(value) === "service_role",
"A server-only Supabase secret or legacy service-role key is required.");
