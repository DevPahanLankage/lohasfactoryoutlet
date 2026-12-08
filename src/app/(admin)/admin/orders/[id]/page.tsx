import { notFound } from "next/navigation";
import { adminOrders } from "@/features/commerce/server/services";
import { orderSchema } from "@/features/commerce/contracts";
import { OrderView } from "@/features/commerce/components/order-view";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const value = await adminOrders({ id: (await params).id }),
    order = orderSchema.nullable().parse(value);
  if (!order) notFound();
  return (
    <div className="storefront admin-order-view">
      <OrderView initial={order} admin />
    </div>
  );
}
