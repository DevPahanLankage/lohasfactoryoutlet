import Link from "next/link";
import { getCatalogueData } from "@/features/admin/server/data";
import {
  EmptyState,
  PageHeading,
  StatusBadge,
} from "@/features/admin/components/primitives";
import { CleanupButton } from "@/features/admin/components/cleanup-button";
import { OrderNotifications } from "@/features/commerce/components/order-notifications";

export default async function AdminPage() {
  const data = await getCatalogueData();
  return (
    <>
      <PageHeading
        eyebrow="Your store, at a glance"
        title="Overview"
        description="A considered space to manage your catalogue, prepare collections and keep every variant in order."
        action={
          <Link className="admin-button" href="/admin/products/new">
            + Add product
          </Link>
        }
      />
      <OrderNotifications />
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        {[
          ["Total products", data.summary.products, "Across your catalogue"],
          ["Published", data.summary.published, "Marked as published"],
          ["Drafts", data.summary.drafts, "Ready for your finishing touches"],
        ].map(([label, value, caption]) => (
          <div key={label} className="admin-card">
            <p className="text-sm text-stone-500">{label}</p>
            <p className="my-3 text-4xl font-semibold tracking-tight">
              {value}
            </p>
            <p className="text-xs text-stone-400">{caption}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Recently updated</h2>
            <Link
              className="text-sm underline underline-offset-4"
              href="/admin/products"
            >
              View catalogue
            </Link>
          </div>
          {data.products.length ? (
            <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Status</th>
                    <th>Last updated</th>
                  </tr>
                </thead>
                <tbody>
                  {data.products.slice(0, 6).map((p) => (
                    <tr key={p.id}>
                      <td>
                        <Link
                          className="font-medium hover:underline"
                          href={`/admin/products/${p.id}`}
                        >
                          {p.name}
                        </Link>
                        <p className="mt-1 text-xs text-stone-400">/{p.slug}</p>
                      </td>
                      <td>
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="text-stone-500">
                        {new Intl.DateTimeFormat("en-LK", {
                          dateStyle: "medium",
                          timeZone: "Asia/Colombo",
                        }).format(new Date(p.updated_at))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="Your catalogue starts here"
              description="Add your first product, then bring it to life with colours, sizes and a carefully selected gallery."
              href="/admin/products/new"
              label="Create your first product"
            />
          )}
        </section>
        <aside className="space-y-5">
          <div className="admin-card">
            <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-stone-500">
              Catalogue essentials
            </p>
            <h2 className="mb-3 text-xl font-semibold">
              Build a clear collection.
            </h2>
            <p className="text-sm leading-6 text-stone-500">
              Organise products with categories and brands. Keep availability
              accurate for every colour and size.
            </p>
            <div className="mt-5 space-y-3">
              {[
                ["Manage categories", "/admin/categories"],
                ["Manage brands", "/admin/brands"],
                ["Review inventory", "/admin/inventory"],
              ].map(([label, href]) => (
                <Link
                  key={href}
                  href={href!}
                  className="block rounded-lg border border-stone-200 px-4 py-3 text-sm font-medium hover:bg-stone-50"
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>
          {data.summary.cleanup_pending > 0 && (
            <div className="admin-card">
              <h2 className="mb-2 font-semibold">File cleanup pending</h2>
              <p className="mb-4 text-sm text-stone-500">
                {data.summary.cleanup_pending} unused files are waiting for safe
                removal.
              </p>
              <CleanupButton />
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
