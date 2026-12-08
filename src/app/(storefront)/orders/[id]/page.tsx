import Link from "next/link";
import { readOrder } from "@/features/commerce/server/services";
import { OrderView } from "@/features/commerce/components/order-view";
export const metadata = {
  title: "Your order",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const result = await readOrder((await params).id).catch(() => null);
  return (
    <section className="store-container store-page">
      {result ? (
        <OrderView initial={result.order} accessCode={result.accessCode} />
      ) : (
        <div className="store-empty">
          <h1>Private order access</h1>
          <p>
            Sign in to the account that placed this order, or enter its private
            access details.
          </p>
          <Link className="store-button" href="/orders/access">
            Enter access details ↗
          </Link>
          <Link className="store-text-link" href="/login">
            Sign in ↗
          </Link>
        </div>
      )}
    </section>
  );
}
