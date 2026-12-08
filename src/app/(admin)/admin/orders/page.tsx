import Link from "next/link";
import { z } from "zod";
import {
  PageHeading,
  Pagination,
} from "@/features/admin/components/primitives";
import { adminOrders } from "@/features/commerce/server/services";
import { orderSchema } from "@/features/commerce/contracts";
import { OrderNotifications } from "@/features/commerce/components/order-notifications";
import { formatLkr } from "@/lib/money";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams,
    page = Math.max(1, Math.min(10000, Number(raw.page) || 1)),
    search = typeof raw.search === "string" ? raw.search.slice(0, 100) : "";
  const data = z
    .object({ total: z.number(), orders: z.array(orderSchema) })
    .parse(await adminOrders({ page, search }));
  return (
    <>
      <PageHeading
        title="Orders"
        description="Customer orders, verified payments and fulfilment, together."
      />
      <OrderNotifications />
      <form className="mb-6 flex gap-3">
        <input
          name="search"
          aria-label="Search orders"
          defaultValue={search}
          placeholder="Order number, customer or email"
        />
        <button className="admin-button">Search</button>
      </form>
      {data.orders.length ? (
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Fulfilment</th>
                <th>Payment</th>
                <th>Total</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {data.orders.map((o) => (
                <tr key={o.id}>
                  <td className="whitespace-nowrap">
                    <p className="font-medium">{o.order_number}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      {new Date(o.placed_at).toLocaleDateString("en-GB", {
                        timeZone: "Asia/Colombo",
                      })}
                    </p>
                  </td>
                  <td>
                    <p>{o.customer_name}</p>
                    <p className="text-xs text-stone-500">{o.email}</p>
                  </td>
                  <td>
                    {o.fulfilment_method} · {o.order_status}
                  </td>
                  <td>
                    {o.payment_status.replaceAll("_", " ")}
                    {o.payment?.review_required && (
                      <p className="text-xs text-red-800">Review required</p>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    {formatLkr(o.grand_total)}
                  </td>
                  <td>
                    <Link className="underline" href={`/admin/orders/${o.id}`}>
                      View order
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <section className="admin-card py-14 text-center">
          <h2 className="text-xl font-semibold">
            {search ? "No matching orders" : "Ready for the first order"}
          </h2>
          <p className="mt-3 text-sm text-stone-500">
            Real orders will appear here once checkout and a verified payment
            provider are enabled.
          </p>
        </section>
      )}
      <Pagination
        total={data.total}
        page={page}
        perPage={24}
        base="/admin/orders"
        query={{ search }}
      />
    </>
  );
}
