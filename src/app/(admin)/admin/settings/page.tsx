import { StoreManager } from "@/features/store/components/store-manager";
import { PageHeading } from "@/features/admin/components/primitives";
import { AdminCommerceSettings } from "@/features/commerce/components/admin-settings";
export default function Page() {
  return (
    <>
      <PageHeading
        title="Store settings"
        description="Delivery rates, collection instructions and stock-hold duration."
      />
      <StoreManager kind="settings" />
      <h2 className="mb-4 mt-10 text-xl font-semibold">
        Delivery & reservations
      </h2>
      <AdminCommerceSettings />
      <section className="admin-card mt-8">
        <h2 className="mb-3 font-semibold">Payment provider setup</h2>
        <p className="text-sm leading-7 text-stone-500">
          No real gateway is registered. Card and KOKO payments remain disabled
          until the owner supplies official provider documentation, merchant
          credentials and sandbox approval. This screen cannot enable an
          unverified payment integration.
        </p>
      </section>
    </>
  );
}
