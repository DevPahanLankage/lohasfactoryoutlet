"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env/public";
import { signInSchema } from "@/lib/validation/auth";
import type { ActionResult } from "@/lib/errors";
import { safeAuthDestination } from "@/lib/validation/auth";
import { mutateCart } from "@/features/commerce/server/services";
import { rateLimit } from "@/features/commerce/server/security";
import { getAppOrigin } from "@/lib/env/server";
import { z } from "zod";

export type SignInState = ActionResult<null> | null;

export async function signIn(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  let destination: "/account" | "/admin" | "/cart" | "/checkout" = "/account";
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Enter a valid email and password.",
      },
    };
  if (!isSupabaseConfigured())
    return {
      ok: false,
      error: { code: "UNAVAILABLE", message: "Sign in is not available yet." },
    };
  try {
    await rateLimit("sign-in", 15, 60);
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error)
      return {
        ok: false,
        error: {
          code: "UNAUTHENTICATED",
          message: "Sign in failed. Check your details and try again.",
        },
      };
    const membership = await supabase.rpc("is_admin");
    if (!membership.error && membership.data === true) destination = "/admin";
    const requested = safeAuthDestination(String(formData.get("next") ?? ""));
    if (requested === "/cart" || requested === "/checkout")
      destination = requested;
    try {
      await mutateCart({ action: "resolve" });
    } catch {
      destination = "/cart";
    }
  } catch {
    return {
      ok: false,
      error: {
        code: "UNAVAILABLE",
        message: "Sign in is temporarily unavailable.",
      },
    };
  }
  redirect(destination);
}

export async function register(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const parsed = z
    .object({
      full_name: z.string().trim().min(2).max(200),
      email: z.email().max(254),
      password: z.string().min(12).max(128),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message:
          parsed.error.issues[0]?.message ?? "Check your account details.",
      },
    };
  const destination = safeAuthDestination(
    String(formData.get("next") ?? "/checkout"),
  );
  let signedIn = false;
  try {
    await rateLimit("registration", 5, 3600);
    const result = await (
      await createClient()
    ).auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { full_name: parsed.data.full_name },
        emailRedirectTo: `${getAppOrigin()}/auth/callback?next=${encodeURIComponent(destination)}`,
      },
    });
    if (result.error)
      return {
        ok: false,
        error: {
          code: "UNAVAILABLE",
          message:
            "Registration could not be completed. Please try again or continue as a guest.",
        },
      };
    signedIn = !!result.data.session;
    if (signedIn) await mutateCart({ action: "resolve" });
  } catch {
    return {
      ok: false,
      error: {
        code: "UNAVAILABLE",
        message:
          "Registration is temporarily unavailable. You can continue as a guest.",
      },
    };
  }
  if (signedIn) redirect(destination);
  return { ok: true, data: null };
}

export async function signOut() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("Unable to sign out. Please try again.");
  redirect("/");
}
