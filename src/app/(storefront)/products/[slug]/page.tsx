import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getPublishedProduct,
  getStoreContext,
  listPublishedProducts,
} from "@/features/catalogue/server/queries";
import { ProductDetail } from "@/features/catalogue/components/product-detail";
import { ProductGrid } from "@/features/catalogue/components/product-card";
import { getAppOrigin } from "@/lib/env/server";
import { z } from "zod";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const p = await getPublishedProduct((await params).slug);
  return {
    title: p?.name ?? "Product not found",
    description: p?.description.slice(0, 160),
  };
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const replace = z.uuid().safeParse(query.replace),
    quantity = z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .safeParse(query.quantity ?? 1);
  const { slug } = await params;
  const [product, context] = await Promise.all([
    getPublishedProduct(slug),
    getStoreContext(),
  ]);
  if (!product) notFound();
  const related = await listPublishedProducts({
    ...(product.brand ? { brand: product.brand.slug } : {}),
    limit: 5,
  });
  return (
    <div className="store-container store-page">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <Link href="/shop">All pieces</Link>
        <span>/</span>
        <span>{product.name}</span>
      </nav>
      <ProductDetail
        product={product}
        phone={context.settings.whatsapp_phone || context.settings.phone}
        canonicalUrl={`${getAppOrigin()}/products/${product.slug}`}
        {...(replace.success ? { replaceVariant: replace.data } : {})}
        initialQuantity={quantity.success ? quantity.data : 1}
      />
      {related.products.some((p) => p.id !== product.id) && (
        <section className="store-section">
          <div className="section-heading">
            <div>
              <p className="store-eyebrow">A little more to discover</p>
              <h2>You might also like</h2>
            </div>
            <Link href="/shop" className="store-text-link">
              Explore all ↗
            </Link>
          </div>
          <ProductGrid
            products={related.products
              .filter((p) => p.id !== product.id)
              .slice(0, 4)}
          />
        </section>
      )}
    </div>
  );
}
