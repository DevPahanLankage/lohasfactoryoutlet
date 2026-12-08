import Link from "next/link";
import { discountPercentage, formatLkr } from "@/lib/money";
import type { PublicProduct } from "../contracts";
import { MediaImage } from "./media-image";

export function ProductCard({
  product: p,
  priority = false,
}: {
  product: PublicProduct;
  priority?: boolean;
}) {
  const image = p.images.find((i) => i.is_main) ?? p.images[0];
  return (
    <article className="product-card">
      <Link
        className="product-card-image"
        href={`/products/${p.slug}`}
        aria-label={`View ${p.name}`}
      >
        {image ? (
          <MediaImage id={image.id} alt={image.alt_text} priority={priority} />
        ) : (
          <span className="media-placeholder">Photograph coming soon</span>
        )}
        {p.discounted_price && (
          <span className="product-card-label">
            −{discountPercentage(p.base_price, p.discounted_price)}%
          </span>
        )}
        {!p.discounted_price && p.is_featured && (
          <span className="product-card-label">The LOHAS edit</span>
        )}
        <span className="product-card-view">
          Discover piece <span aria-hidden="true">↗</span>
        </span>
      </Link>
      <div className="product-card-info">
        <p className="product-brand">{p.brand?.name ?? "LOHAS selection"}</p>
        <h3>
          <Link href={`/products/${p.slug}`}>{p.name}</Link>
        </h3>
        <p className="product-card-price">
          {formatLkr(p.discounted_price ?? p.base_price)}{" "}
          {p.discounted_price && <del>{formatLkr(p.base_price)}</del>}
        </p>
        <div className="product-card-meta">
          <span>
            {p.colours.length} {p.colours.length === 1 ? "colour" : "colours"}
          </span>
          <span>{p.available > 0 ? "In stock" : "Out of stock"}</span>
        </div>
      </div>
    </article>
  );
}
export function ProductGrid({
  products,
  eager = false,
}: {
  products: PublicProduct[];
  eager?: boolean;
}) {
  return (
    <div className="product-grid">
      {products.map((p, i) => (
        <ProductCard key={p.id} product={p} priority={eager && i < 3} />
      ))}
    </div>
  );
}
