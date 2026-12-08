import Link from "next/link";
import { accountData } from "@/features/orders/server/account";
import { requireUser } from "@/features/auth/server/guards";
import { signOut } from "@/features/auth/server/actions";
import { ProfileForm } from "@/features/orders/profile-form";
import { formatLkr } from "@/lib/money";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Your account",
  robots: { index: false, follow: false },
};
export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await requireUser();
  const query = await searchParams,
    page = /^[1-9]\d{0,3}$/.test(query.page ?? "1")
      ? Number(query.page ?? 1)
      : 1;
  let data: Awaited<ReturnType<typeof accountData>>;
  try {
    data = await accountData(page);
  } catch {
    return (
      <section className="store-container store-page">
        <h1>Your account</h1>
        <p role="alert">Your details could not be loaded. Please try again.</p>
        <Link href="/account" className="store-button">
          Reload account
        </Link>
      </section>
    );
  }
  return (
    <section className="store-container store-page">
      <p className="store-eyebrow">Your LOHAS account</p>
      <h1>A place for your pieces.</h1>
      <p>Signed in as {data.email}.</p>
      <div className="account-toolbar">
        <Link href="/cart">Your bag</Link>
        <Link href="/orders/access">Access a guest order</Link>
        <form action={signOut}>
          <button className="store-text-link">Sign out</button>
        </form>
      </div>
      <div className="account-grid">
        <ProfileForm initial={data.profile} />
        <section>
          <h2>Your orders</h2>
          <p>
            Account purchases appear here. Guest orders keep their private
            access code and are not linked by email.
          </p>
          <div className="account-orders">
            {data.orders.map((o) => (
              <article key={o.id} className="account-order">
                <Link href={`/orders/${o.id}`}>{o.order_number}</Link>
                <p>
                  {new Date(o.placed_at).toLocaleDateString("en-GB", {
                    timeZone: "Asia/Colombo",
                  })}
                </p>
                <p>
                  Fulfilment: {o.order_status.replaceAll("_", " ")} · Payment:{" "}
                  {o.payment_status.replaceAll("_", " ")}
                </p>
                <strong>{formatLkr(o.grand_total)}</strong>
              </article>
            ))}
          </div>
          {!data.orders.length && (
            <div className="store-empty">
              <h3>
                {page > 1
                  ? "No orders on this page."
                  : "Your next favourite is waiting."}
              </h3>
              <p>
                {page > 1
                  ? "Return to the previous page to see your orders."
                  : "You have no account orders yet."}
              </p>
              <Link href="/shop" className="store-text-link">
                Explore the collection
              </Link>
            </div>
          )}
          <nav className="account-pagination" aria-label="Order history pages">
            {page > 1 && (
              <Link href={`/account?page=${page - 1}`}>Previous page</Link>
            )}
            {data.total > page * 12 && (
              <Link href={`/account?page=${page + 1}`}>Next page</Link>
            )}
          </nav>
        </section>
      </div>
    </section>
  );
}
