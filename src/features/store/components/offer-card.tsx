import { formatLkr } from "@/lib/money";
import type { Offer } from "../contracts";
export function OfferCard({ offer: p }: { offer: Offer }) {
  return (
    <article className="offer-card">
      <p className="store-eyebrow">A considered saving</p>
      <h2>{p.name}</h2>
      <p>{p.description}</p>
      <code>{p.code}</code>
      <p>
        {p.kind === "percentage"
          ? `${p.percentage}% off eligible items`
          : `${formatLkr(p.fixed_amount ?? "0.00")} off eligible items`}
        {p.product_scoped ? " · Selected products" : " · Store-wide"}
      </p>
      <p>
        Minimum products subtotal: {formatLkr(p.minimum_subtotal)}.
        {p.maximum_discount
          ? ` Maximum discount: ${formatLkr(p.maximum_discount)}.`
          : ""}
      </p>
      <p>
        Ends{" "}
        {new Date(p.ends_at).toLocaleString("en-GB", {
          timeZone: "Asia/Colombo",
        })}{" "}
        (Sri Lanka). Availability and usage limits are checked at checkout.
      </p>
    </article>
  );
}
