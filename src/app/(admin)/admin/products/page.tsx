import Image from "next/image";
import Link from "next/link";
import { getCatalogueData } from "@/features/admin/server/data";
import {
  EmptyState,
  PageHeading,
  Pagination,
  StatusBadge,
} from "@/features/admin/components/primitives";
import { formatLkr } from "@/lib/money";
export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const query = Object.fromEntries(
    Object.entries(raw).filter(
      (v): v is [string, string] => typeof v[1] === "string",
    ),
  );
  const page = Math.max(1, Math.min(100000, Number(query.page) || 1));
  const data = await getCatalogueData({
    search: query.search ?? "",
    status: query.status ?? "",
    ...(query.brand ? { brand: query.brand } : {}),
    page,
  });
  return (
    <>
      <PageHeading
        title="Products"
        description="Create, organise and refine the pieces in your catalogue."
        action={
          <Link className="admin-button" href="/admin/products/new">
            + Add product
          </Link>
        }
      />
      {query.notice && (
        <p
          role="status"
          className="mb-5 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          {query.notice === "archived"
            ? "Product archived to preserve its stock and references."
            : "Product deleted. Unused files are queued for cleanup."}
        </p>
      )}
      <form className="mb-6 grid gap-3 md:grid-cols-[1fr_170px_170px_auto]">
        <input
          name="search"
          aria-label="Search products"
          defaultValue={query.search}
          placeholder="Search product name or slug…"
        />
        <select
          name="status"
          aria-label="Filter by status"
          defaultValue={query.status ?? ""}
        >
          <option value="">All statuses</option>
          <option value="active">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <select
          name="brand"
          aria-label="Filter by brand"
          defaultValue={query.brand ?? ""}
        >
          <option value="">All brands</option>
          {data.brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <button className="admin-button admin-secondary">Apply filters</button>
      </form>
      {data.products.length ? (
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Status</th>
                <th>Brand</th>
                <th>Price</th>
                <th>Variants</th>
                <th>
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.products.map((p) => {
                const image =
                  data.images.find((i) => i.product_id === p.id && i.is_main) ??
                  data.images.find((i) => i.product_id === p.id);
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="flex min-w-60 items-center gap-4">
                        <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-stone-100">
                          {image?.url ? (
                            <Image
                              fill
                              unoptimized
                              src={image.url}
                              alt={image.alt_text}
                              className="object-contain p-1"
                            />
                          ) : (
                            <span className="grid h-full place-items-center text-lg text-stone-300">
                              ◇
                            </span>
                          )}
                        </div>
                        <div>
                          <Link
                            className="font-medium hover:underline"
                            href={`/admin/products/${p.id}`}
                          >
                            {p.name}
                          </Link>
                          <p className="mt-1 text-xs text-stone-400">
                            {p.is_featured ? "Featured · " : ""}/{p.slug}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="text-stone-500">
                      {data.brands.find((b) => b.id === p.brand_id)?.name ??
                        "—"}
                    </td>
                    <td className="whitespace-nowrap">
                      {formatLkr(p.discounted_price ?? p.base_price)}
                      {p.discounted_price && (
                        <p className="mt-1 text-xs text-stone-400 line-through">
                          {formatLkr(p.base_price)}
                        </p>
                      )}
                    </td>
                    <td className="text-stone-500">
                      {
                        data.variants.filter((v) => v.product_id === p.id)
                          .length
                      }
                    </td>
                    <td>
                      <Link
                        className="text-sm underline underline-offset-4"
                        href={`/admin/products/${p.id}`}
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title={
            data.summary.products
              ? "No products match your filters"
              : "Make room for your first product"
          }
          description="Add a draft with your product details, then build its colour-size variants and gallery."
          href="/admin/products/new"
          label="Add a product"
        />
      )}
      <Pagination
        total={data.total}
        page={page}
        perPage={24}
        base="/admin/products"
        query={query}
      />
    </>
  );
}
