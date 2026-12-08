"use client";

import { useActionState } from "react";
import { signIn } from "@/features/auth/server/actions";
import { Button } from "@/components/ui/button";

export function SignInForm({ next = "/account" }: { next?: string }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="mt-8 max-w-sm space-y-5">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="email" className="mb-2 block font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          className="w-full rounded border border-black/30 bg-white p-3"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-2 block font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={256}
          className="w-full rounded border border-black/30 bg-white p-3"
        />
      </div>
      <p aria-live="polite" className="text-red-800">
        {state && !state.ok ? state.error.message : ""}
      </p>
      <Button disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
