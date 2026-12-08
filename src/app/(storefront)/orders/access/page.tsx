import { OrderAccess } from "@/features/commerce/components/order-access";
export const metadata = {
  title: "Private order access",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <section className="store-container store-page">
      <p className="store-eyebrow">Just between us</p>
      <h1>Your order, securely.</h1>
      <OrderAccess />
    </section>
  );
}
