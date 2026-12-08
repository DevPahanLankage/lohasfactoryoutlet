import Link from "next/link";
import {
  getCatalogueData,
  getInventoryData,
} from "@/features/admin/server/data";
import {
  EmptyState,
  PageHeading,
  Pagination,
} from "@/features/admin/components/primitives";
import {
  InventoryTable,
  ThresholdForm,
} from "@/features/admin/components/inventory-table";
export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams,
    query = Object.fromEntries(
      Object.entries(raw).filter(
        (v): v is [string, string] => typeof v[1] === "string",
      ),
    );
  const page = Math.max(1, Math.min(100000, Number(query.page) || 1));
  const [catalogue, inventory] = await Promise.all([
    getCatalogueData(),
    getInventoryData({
      search: query.search ?? "",
      stock: query.stock ?? "",
      ...(query.brand ? { brand: query.brand } : {}),
      page,
    }),
  ]);
  return (
    <>
      <PageHeading
        title="Inventory"
        description="Manage stock at the colour-size level, with live reservations kept separate from available units."
        action={
          <Link href="/admin/sizes" className="admin-button admin-secondary">
            Manage sizes
          </Link>
        }
      />
      <ThresholdForm threshold={inventory.threshold} />
      <form className="mb-6 grid gap-3 md:grid-cols-[1fr_170px_170px_auto]">
        <input
          name="search"
          aria-label="Search inventory"
          defaultValue={query.search}
          placeholder="Search product or SKU…"
        />
        <select
          aria-label="Inventory brand"
          name="brand"
          defaultValue={query.brand ?? ""}
        >
          <option value="">All brands</option>
          {catalogue.brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select
          name="stock"
          aria-label="Stock status"
          defaultValue={query.stock ?? ""}
        >
          <option value="">All stock statuses</option>
          <option value="out">Out of stock</option>
          <option value="low">Low stock</option>
          <option value="available">Available</option>
        </select>
        <button className="admin-button admin-secondary">Apply filters</button>
      </form>
      {inventory.rows.length ? (
        <InventoryTable rows={inventory.rows} threshold={inventory.threshold} />
      ) : (
        <EmptyState
          title="No matching inventory"
          description="Create colour-size variants in a product, or adjust your filters to find existing stock."
          href="/admin/products"
          label="Open products"
        />
      )}
      <Pagination
        total={inventory.total}
        page={page}
        perPage={50}
        base="/admin/inventory"
        query={query}
      />
    </>
  );
}
