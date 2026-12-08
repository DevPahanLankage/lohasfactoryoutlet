import Link from "next/link";
import { getStoreContext } from "@/features/catalogue/server/queries";
import { OfferCard } from "@/features/store/components/offer-card";
export const metadata = { title: "Current offers" };
export default async function Page() {
  const c = await getStoreContext();
  return (
    <section className="store-container store-page">
      <p className="store-eyebrow">The current edit</p>
      <h1>Thoughtful savings.</h1>
      <p>
        Promotion codes apply only when their rules are met. Online purchasing
        remains unavailable while payment integration is being prepared.
      </p>
      <div className="store-offers">
        {c.promotions.map((p) => (
          <OfferCard key={p.id} offer={p} />
        ))}
      </div>
      {!c.promotions.length && (
        <div className="store-empty">
          <h2>No current promotions.</h2>
          <p>Explore the collection or contact the store for help choosing.</p>
        </div>
      )}
      <Link href="/shop" className="store-text-link">
        Explore the collection
      </Link>
    </section>
  );
}
