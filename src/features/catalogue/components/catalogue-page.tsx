import Link from "next/link";
import { notFound } from "next/navigation";
import {
  filterSchema,
  type CatalogueFilters,
  type StoreContext,
} from "../contracts";
import { getStoreContext, listPublishedProducts } from "../server/queries";
import { ProductGrid } from "./product-card";
import { Icon } from "./icons";
import { FilterDisclosure } from "./filter-disclosure";

type Raw = Record<string, string | string[] | undefined>;
const labels: Record<string, string> = {
  "new-arrivals": "New arrivals",
  "best-sellers": "Best sellers",
  "exclusive-deals": "Exclusive deals",
  "limited-stock": "Limited stock",
  "featured-products": "The featured edit",
};
function Filters({
  context: c,
  filters: f,
  base,
}: {
  context: StoreContext;
  filters: CatalogueFilters;
  base: string;
}) {
  return (
    <FilterDisclosure>
      <form action="/shop">
        <label>
          Search
          <input
            name="search"
            defaultValue={f.search}
            maxLength={120}
            placeholder="Name or brand"
          />
        </label>
        <label>
          Category
          <select
            name="category"
            aria-label="Category"
            defaultValue={f.category}
          >
            <option value="">All categories</option>
            {c.categories.map((v) => (
              <option key={v.id} value={v.slug}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Brand
          <select name="brand" aria-label="Brand" defaultValue={f.brand}>
            <option value="">All brands</option>
            {c.brands.map((v) => (
              <option key={v.id} value={v.slug}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Size
          <select name="size" aria-label="Size" defaultValue={f.size}>
            <option value="">All sizes</option>
            {c.sizes.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Colour
          <select name="colour" aria-label="Colour" defaultValue={f.colour}>
            <option value="">All colours</option>
            {c.colours.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Price range · LKR</legend>
          <div className="price-inputs">
            <input
              aria-label="Minimum price"
              name="min"
              inputMode="decimal"
              defaultValue={f.min}
              placeholder="Min"
            />
            <span>—</span>
            <input
              aria-label="Maximum price"
              name="max"
              inputMode="decimal"
              defaultValue={f.max}
              placeholder="Max"
            />
          </div>
        </fieldset>
        <label>
          Availability
          <select
            name="availability"
            aria-label="Availability"
            defaultValue={f.availability}
          >
            <option value="">All pieces</option>
            <option value="in-stock">In stock</option>
            <option value="out-of-stock">Out of stock</option>
          </select>
        </label>
        <label>
          Collection
          <select
            name="collection"
            aria-label="Collection"
            defaultValue={f.collection}
          >
            <option value="">All collections</option>
            {Object.entries(labels).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select name="sort" aria-label="Sort by" defaultValue={f.sort}>
            <option value="newest">Newest first</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="name">Name: A–Z</option>
            <option value="featured">Featured first</option>
          </select>
        </label>
        <button className="store-button">
          Apply filters <Icon name="arrow" />
        </button>
        <Link className="store-text-link" href={base}>
          Clear filters
        </Link>
      </form>
    </FilterDisclosure>
  );
}
export async function CataloguePage({
  raw,
  category,
  brand,
  base = "/shop",
  title,
}: {
  raw: Raw;
  category?: string;
  brand?: string;
  base?: string;
  title?: string;
}) {
  const c = await getStoreContext();
  const cat = category ? c.categories.find((v) => v.slug === category) : null,
    b = brand ? c.brands.find((v) => v.slug === brand) : null;
  if ((category && !cat) || (brand && !b)) notFound();
  const clean = Object.fromEntries(
    Object.entries(raw).filter(
      (v): v is [string, string] => typeof v[1] === "string",
    ),
  );
  const parsed = filterSchema.safeParse({
    ...clean,
    ...(category ? { category } : {}),
    ...(brand ? { brand } : {}),
  });
  if (!parsed.success)
    return (
      <section className="store-container store-page">
        <p className="store-eyebrow">The catalogue</p>
        <h1>Let’s refine that search.</h1>
        <p role="alert">Choose valid prices and filters, then try again.</p>
        <Link className="store-button" href={base}>
          Clear filters
        </Link>
      </section>
    );
  const filters = parsed.data,
    data = await listPublishedProducts(filters);
  const heading =
    cat?.name ?? b?.name ?? title ?? labels[filters.collection] ?? "All pieces";
  const pageUrl = (page: number) =>
    `${base}?${new URLSearchParams(Object.entries({ ...clean, page: String(page) }))}`;
  return (
    <section className="store-container store-page">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <Link href="/shop">The catalogue</Link>
        {(cat || b) && (
          <>
            <span>/</span>
            <span>{heading}</span>
          </>
        )}
      </nav>
      <div className="catalogue-heading">
        <div>
          <p className="store-eyebrow">Find your everyday favourites</p>
          <h1>{heading}</h1>
        </div>
        <p>
          Good pieces. Your own way.
          <br />
          Explore the latest from LOHAS.
        </p>
      </div>
      {cat && (
        <div className="category-links">
          {c.categories
            .filter((v) => v.parent_id === cat.id)
            .map((v) => (
              <Link key={v.id} href={`/categories/${v.slug}`}>
                {v.name} ↗
              </Link>
            ))}
        </div>
      )}
      <div className="catalogue-layout">
        <Filters context={c} filters={filters} base={base} />
        <div className="catalogue-results">
          <div className="catalogue-count">
            <span>
              {data.total} {data.total === 1 ? "piece" : "pieces"}
              {filters.search ? ` for “${filters.search}”` : ""}
            </span>
            <span>Prices in LKR</span>
          </div>
          {data.products.length ? (
            <ProductGrid products={data.products} eager />
          ) : (
            <div className="store-empty">
              <span className="store-eyebrow">Room for discovery</span>
              <h2>
                {filters.search ||
                filters.brand ||
                filters.size ||
                filters.colour
                  ? "Nothing quite matches. Yet."
                  : "Something good is on its way."}
              </h2>
              <p>
                Try a different filter, explore all pieces, or ask us what’s
                available in store.
              </p>
              <Link className="store-text-link" href="/shop">
                Explore all pieces ↗
              </Link>
              <Link className="store-text-link" href="/contact">
                Get in touch ↗
              </Link>
            </div>
          )}
          <nav className="store-pagination" aria-label="Catalogue pages">
            <span>
              Page {filters.page} of {Math.max(1, Math.ceil(data.total / 24))}
            </span>
            <div>
              {filters.page > 1 && (
                <Link href={pageUrl(filters.page - 1)} rel="prev">
                  ← Previous
                </Link>
              )}
              {filters.page * 24 < data.total && (
                <Link href={pageUrl(filters.page + 1)} rel="next">
                  Next →
                </Link>
              )}
            </div>
          </nav>
        </div>
      </div>
    </section>
  );
}
