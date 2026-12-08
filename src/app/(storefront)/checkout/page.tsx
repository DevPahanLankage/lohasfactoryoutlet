import { CheckoutForm } from "@/features/commerce/components/checkout-form";
export const metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <section className="store-container store-page">
      <p className="store-eyebrow">A few details, thoughtfully done</p>
      <h1>Make it yours.</h1>
      <CheckoutForm />
    </section>
  );
}
