import Link from "next/link";
import { getStoreContext } from "@/features/catalogue/server/queries";
export const metadata = { title: "Discover brands" };
export default async function Page() {
  const c = await getStoreContext();
  return (
    <section className="store-container store-page brand-directory">
      <p className="store-eyebrow">Labels, discovered</p>
      <h1>A world of personal style.</h1>
      <p>
        Explore the brands in our catalogue. Find the pieces that feel like you.
      </p>
      <div className="brand-list">
        {c.brands.map((b) => (
          <Link key={b.id} href={`/brands/${b.slug}`}>
            {b.name}
            <span aria-hidden="true">↗</span>
          </Link>
        ))}
      </div>
      {!c.brands.length && (
        <p className="store-empty">
          Our brand selection is being prepared.{" "}
          <Link href="/shop">Explore all pieces ↗</Link>
        </p>
      )}
    </section>
  );
}
