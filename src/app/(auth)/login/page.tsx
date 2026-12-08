import { isSupabaseConfigured } from "@/lib/env/public";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { safeAuthDestination } from "@/lib/validation/auth";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <section className="store-container store-page auth-page">
      <h1 className="text-3xl font-bold">Sign in</h1>
      {isSupabaseConfigured() ? (
        <SignInForm
          next={safeAuthDestination(
            typeof query.next === "string" ? query.next : null,
          )}
        />
      ) : (
        <p className="mt-5">
          Online accounts are being prepared. Please check back soon.
        </p>
      )}
      <div className="account-toolbar">
        <Link
          className="store-text-link"
          href={`/register?next=${encodeURIComponent(safeAuthDestination(typeof query.next === "string" ? query.next : null))}`}
        >
          Create an account
        </Link>
        <Link className="store-text-link" href="/orders/access">
          Track a guest order
        </Link>
        <Link className="store-text-link" href="/shop">
          Continue browsing
        </Link>
      </div>
    </section>
  );
}
