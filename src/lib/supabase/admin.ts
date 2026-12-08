import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "@/lib/env/public";
import { getSupabaseSecret } from "@/lib/env/server";
import type { Database } from "@/types/database";

/** Bypasses RLS. Only call after explicit authorization inside a narrow server service. */
export function createPrivilegedClient() {
  return createClient<Database>(getPublicSupabaseEnv().url, getSupabaseSecret(), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });
}
