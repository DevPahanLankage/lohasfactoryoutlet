import Link from "next/link";
export default function NotFound() {
  return (
    <section className="store-container store-page planned-bag">
      <p className="store-eyebrow">A different direction</p>
      <h1>Page not found</h1>
      <p>
        This piece or collection may no longer be available. There’s always
        something else to discover.
      </p>
      <Link href="/shop" className="store-button">
        Explore the catalogue ↗
      </Link>
    </section>
  );
}
