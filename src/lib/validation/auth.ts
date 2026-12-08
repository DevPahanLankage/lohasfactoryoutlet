import { z } from "zod";

export const signInSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(256)
});

/** Restrict redirects to known destinations; never trust a supplied URL. */
export function safeAuthDestination(value: string | null | undefined): "/account" | "/admin" | "/cart" | "/checkout" {
  return value === "/admin" || value==="/cart" || value==="/checkout" ? value : "/account";
}
