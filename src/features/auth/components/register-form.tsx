"use client";
import Link from "next/link";
import { useActionState } from "react";
import { register } from "../server/actions";
export function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(register, null);
  return (
    <form action={action} className="mt-8 space-y-5">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        Full name
        <input
          name="full_name"
          autoComplete="name"
          required
          minLength={2}
          maxLength={200}
        />
      </label>
      <label className="block">
        Email address
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
      </label>
      <label className="block">
        Password (at least 12 characters)
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
        />
      </label>
      <p role="status" className="commerce-error">
        {state?.ok
          ? "Check your email to confirm the account, then return to your bag."
          : state && !state.ok
            ? state.error.message
            : ""}
      </p>
      <button className="store-button" disabled={pending}>
        {pending ? "Creating your account…" : "Create account ↗"}
      </button>
      <Link className="store-text-link block" href="/checkout">
        Continue as a guest ↗
      </Link>
    </form>
  );
}
