import Image from "next/image";
import { defaultHomeSections } from "@/features/store/homepage";
import Link from "next/link";
import { sectionContentSchema } from "@/features/store/contracts";
import {
  getStoreContext,
  listPublishedProducts,
} from "@/features/catalogue/server/queries";
import {
  collectionSchema,
  type StoreContext,
} from "@/features/catalogue/contracts";
import { ProductGrid } from "@/features/catalogue/components/product-card";
import { MediaImage } from "@/features/catalogue/components/media-image";
import { Icon } from "@/features/catalogue/components/icons";
import { safeLocalPath } from "@/features/catalogue/model";

async function Collection({
  section: s,
  context: c,
}: {
  section: StoreContext["sections"][number];
  context: StoreContext;
}) {
  const content = sectionContentSchema.safeParse(s.content);
  if (!content.success) return null;
  if (s.key === "featured-brands")
    return c.brands.length ? (
      <section className="store-section brand-strip">
        <p className="store-eyebrow">Explore the labels</p>
        <div className="section-heading">
          <h2>{s.title}</h2>
          {content.data.body && <p>{content.data.body}</p>}
          <Link href="/brands" className="store-text-link">
            Discover all ↗
          </Link>
        </div>
        <div>
          {c.brands
            .filter(
              (b) =>
                !content.data.brand_ids.length ||
                content.data.brand_ids.includes(b.id),
            )
            .slice(0, content.data.limit)
            .map((b) => (
              <Link href={`/brands/${b.slug}`} key={b.id}>
                {b.name}
              </Link>
            ))}
        </div>
      </section>
    ) : null;
  if (s.kind === "text")
    return content.data.body ? (
      <section className="store-section editorial-text">
        <p className="store-eyebrow">The LOHAS journal</p>
        <h2>{s.title}</h2>
        <p>{content.data.body}</p>
      </section>
    ) : null;
  const collection =
    content.data.collection ?? collectionSchema.safeParse(s.key).data ?? "";
  const category = content.data.category;
  if (s.kind === "category" && !c.categories.some((v) => v.slug === category))
    return null;
  const data = await listPublishedProducts({
    collection: content.data.product_ids.length ? "" : collection,
    ...(content.data.product_ids.length
      ? { product_ids: content.data.product_ids }
      : {}),
    ...(content.data.brand ? { brand: content.data.brand } : {}),
    ...(category ? { category } : {}),
    limit: content.data.limit,
  });
  if (!data.products.length)
    return s.key === "new-arrivals" ? (
      <section className="store-section">
        <div className="section-heading">
          <div>
            <p className="store-eyebrow">A fresh perspective</p>
            <h2>{s.title}</h2>
            {content.data.body && <p>{content.data.body}</p>}
          </div>
          <Link className="store-text-link" href="/shop">
            Explore the catalogue ↗
          </Link>
        </div>
        <div className="home-empty">
          <span>THE NEXT CHAPTER</span>
          <h3>New favourites are on their way.</h3>
          <p>
            Our online edit is taking shape. In the meantime, discover clothing
            and accessories at our Kadawatha store.
          </p>
          <Link className="store-text-link" href="/contact">
            Visit us in store ↗
          </Link>
        </div>
      </section>
    ) : null;
  return (
    <section className="store-section">
      <div className="section-heading">
        <div>
          <p className="store-eyebrow">
            {collection === "exclusive-deals"
              ? "A considered saving"
              : "Selected for your everyday"}
          </p>
          <h2>{s.title}</h2>
          {content.data.body && <p>{content.data.body}</p>}
        </div>
        <Link
          href={
            category
              ? `/categories/${category}`
              : `/shop?collection=${collection}`
          }
          className="store-text-link"
        >
          View the edit ↗
        </Link>
      </div>
      <ProductGrid products={data.products} />
    </section>
  );
}
export const metadata = {
  title: "LOHAS Factory Outlet | Clothing & accessories, Kadawatha",
  description:
    "Explore the LOHAS edit. Clothing, accessories and everyday favourites at LOHAS Factory Outlet, Kadawatha, Sri Lanka.",
};
export default async function Home() {
  const c = await getStoreContext(),
    roots = c.categories.filter((v) => !v.parent_id);
  const sections = c.sections_configured ? c.sections : defaultHomeSections;
  return (
    <>
      <section className="editorial-hero">
        <div className="hero-copy">
          <p className="store-eyebrow">
            <span className="tiny-rule" /> THE EVERYDAY EDIT
          </p>
          <h1>
            Less ordinary.
            <br />
            <em>More you.</em>
          </h1>
          <p>
            Clothing and accessories for the way you live.
            <br />
            Find your next favourite at LOHAS.
          </p>
          <Link className="store-button" href="/shop">
            Explore the collection <Icon name="arrow" />
          </Link>
          <div className="hero-bottom">
            <span>LOHAS FACTORY OUTLET</span>
            <span>KADAWATHA · SRI LANKA</span>
          </div>
        </div>
        <div className="hero-photograph">
          <Image
            src="/editorial/wardrobe.jpg"
            fill
            preload
            sizes="(max-width: 800px) 100vw, 56vw"
            alt="A hand browsing a rail of clothing in warm neutral tones"
            className="object-cover"
          />
          <span className="hero-photo-caption">
            A study in everyday style / Editorial inspiration
          </span>
        </div>
      </section>
      <div className="editorial-divider">
        <span>Clothing & accessories</span>
        <span>Discover your own expression</span>
        <span>Visit us in Kadawatha ↗</span>
      </div>
      <div className="store-container">
        {roots.length > 0 && (
          <section className="store-section collection-intro">
            <div>
              <p className="store-eyebrow">Consider this your starting point</p>
              <h2>
                A wardrobe.
                <br />
                <em>Uniquely yours.</em>
              </h2>
            </div>
            <div className="collection-links">
              {roots.map((cat, i) => (
                <Link key={cat.id} href={`/categories/${cat.slug}`}>
                  <span className="collection-number">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    {cat.name}
                    <small>
                      {c.categories
                        .filter((v) => v.parent_id === cat.id)
                        .map((v) => v.name)
                        .slice(0, 4)
                        .join(" · ")}
                    </small>
                  </span>
                  <Icon name="arrow" />
                </Link>
              ))}
            </div>
          </section>
        )}
        {sections.slice(0, 12).map((s) => (
          <Collection key={s.key} section={s} context={c} />
        ))}
        {c.banners.map((b) => (
          <section className="store-section campaign-banner" key={b.id}>
            <div className="campaign-image">
              <MediaImage id={b.id} kind="banner" alt={b.alt_text} large />
            </div>
            <div>
              <p className="store-eyebrow">In the spotlight</p>
              <h2>{b.title}</h2>
              <p>{b.description}</p>
              {safeLocalPath(b.link_path) && (
                <Link
                  className="store-text-link"
                  href={safeLocalPath(b.link_path)!}
                >
                  Discover more ↗
                </Link>
              )}
            </div>
          </section>
        ))}
        <section className="store-section visit-section">
          <p className="store-eyebrow">OFFLINE, AND ALWAYS PERSONAL</p>
          <h2>
            Some things are better
            <br />
            <em>discovered in person.</em>
          </h2>
          <p>
            Feel the fabric. Find your fit. Make it yours.
            <br />
            Visit {c.settings.business_name} in Kadawatha.
          </p>
          <Link className="store-button store-button-light" href="/contact">
            Come say hello <Icon name="arrow" />
          </Link>
          <span className="visit-coordinate">{c.settings.address}</span>
        </section>
      </div>
    </>
  );
}
