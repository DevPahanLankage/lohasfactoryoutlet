import { CartView } from "@/features/commerce/components/cart-view";
export const metadata = { title: "Your shopping bag" };
export default function Page() {
  return (
    <section className="store-container store-page bag-page">
      <p className="store-eyebrow">Good choices, your way</p>
      <h1>Your bag.</h1>
      <CartView />
    </section>
  );
}
