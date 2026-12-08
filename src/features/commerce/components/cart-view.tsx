"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatLkr } from "@/lib/money";
import { MediaImage } from "@/features/catalogue/components/media-image";
import type { Cart } from "../contracts";
import { commerceFetch, bagChanged } from "./client-api";
const issueText = {
  price_changed: "The price has changed. Review the current price below.",
  unavailable: "This piece is no longer available. Remove it to continue.",
  insufficient_stock:
    "There is less stock available. Reduce the quantity or remove this piece.",
};
export function CartView() {
  const [cart, setCart] = useState<Cart | null>(null),
    [loading, setLoading] = useState(true),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [signedIn, setSignedIn] = useState(false),
    router = useRouter();
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await commerceFetch<{
          cart: Cart | null;
          signedIn: boolean;
        }>("/api/commerce/cart", { action: "resolve" });
        if (active) {
          setCart(result.cart);
          setSignedIn(result.signedIn);
          bagChanged();
        }
      } catch (e) {
        if (active)
          setMessage(
            e instanceof Error ? e.message : "Your bag could not be loaded.",
          );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  async function update(input: unknown) {
    setPending(true);
    setMessage("");
    try {
      const result = await commerceFetch<{ cart: Cart }>(
        "/api/commerce/cart",
        input,
      );
      setCart(result.cart);
      bagChanged();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "The bag could not be updated.",
      );
    } finally {
      setPending(false);
    }
  }
  if (loading)
    return (
      <p role="status" className="commerce-loading">
        Opening your bag…
      </p>
    );
  if (!cart || !cart.items.length)
    return (
      <div className="store-empty">
        <h2>A little room for something good.</h2>
        <p>
          {message ||
            "Your bag is empty. Explore the edit and find your next favourite."}
        </p>
        <Link href="/shop" className="store-button">
          Explore all pieces ↗
        </Link>
      </div>
    );
  return (
    <>
      <p role="alert" className="commerce-error">
        {message}
      </p>
      {cart.notice && <p className="commerce-notice">{cart.notice}</p>}
      {cart.pending_order && (
        <div className="commerce-notice">
          <p>This bag has a pending order. Review it before making changes.</p>
          <button
            className="store-text-link"
            onClick={() =>
              void commerceFetch<{ url: string }>("/api/commerce/resume", {})
                .then((r) => router.push(r.url))
                .catch((e) => setMessage(e.message))
            }
          >
            View pending order ↗
          </button>
        </div>
      )}
      <div className="commerce-grid">
        <div className="bag-lines">
          {cart.items.map((item) => (
            <BagLine
              key={`${item.variant_id}-${cart.revision}`}
              item={item}
              pending={pending || !!cart.pending_order}
              update={update}
            />
          ))}
        </div>
        <aside className="order-summary">
          <p className="store-eyebrow">The pieces you chose</p>
          <h2>Your bag summary</h2>
          <dl>
            <div>
              <dt>Items subtotal</dt>
              <dd>{formatLkr(cart.subtotal)}</dd>
            </div>
            <div>
              <dt>Delivery</dt>
              <dd>Calculated at checkout</dd>
            </div>
          </dl>
          <p>
            Current sale prices are included. Promotions and fulfilment are
            reviewed at checkout. Items in your bag are not reserved.
          </p>
          {cart.items.some((i) => i.issue === "price_changed") && (
            <button
              className="store-button"
              disabled={pending}
              onClick={() => void update({ action: "accept_prices" })}
            >
              Accept current prices
            </button>
          )}
          {!cart.pending_order && !cart.items.some((i) => i.issue) ? (
            <Link href="/checkout" className="store-button">
              Review checkout ↗
            </Link>
          ) : (
            <p className="commerce-error">
              Review the highlighted items before continuing.
            </p>
          )}
          {!signedIn && (
            <Link className="store-text-link" href="/login?next=/cart">
              Sign in to save your bag to your account ↗
            </Link>
          )}
          <Link className="store-text-link" href="/shop">
            Continue exploring ↗
          </Link>
        </aside>
      </div>
    </>
  );
}
function BagLine({
  item,
  pending,
  update,
}: {
  item: Cart["items"][number];
  pending: boolean;
  update: (v: unknown) => Promise<void>;
}) {
  const [quantity, setQuantity] = useState(item.quantity);
  return (
    <article className="bag-line">
      <Link className="bag-image" href={`/products/${item.slug}`}>
        {item.image_id ? (
          <MediaImage id={item.image_id} alt={`${item.name}, ${item.colour}`} />
        ) : (
          <span className="media-placeholder">Image unavailable</span>
        )}
      </Link>
      <div className="bag-line-details">
        <h2>
          <Link href={`/products/${item.slug}`}>{item.name}</Link>
        </h2>
        <p>
          {item.colour} / {item.size}
        </p>
        <p>
          {formatLkr(item.unit_price)} per item{" "}
          {item.regular_price !== item.unit_price && (
            <del>{formatLkr(item.regular_price)}</del>
          )}
        </p>
        {item.issue && (
          <p className="commerce-error">{issueText[item.issue]}</p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void update({
              action: "set",
              variant_id: item.variant_id,
              quantity,
            });
          }}
        >
          <label>
            Quantity for {item.name}
            <input
              aria-label={`Quantity for ${item.name} ${item.colour} ${item.size}`}
              type="number"
              min={0}
              max={100}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              disabled={pending}
            />
          </label>
          <button
            className="store-text-link"
            disabled={pending || !Number.isInteger(quantity)}
          >
            Update
          </button>
          <button
            className="store-text-link"
            type="button"
            disabled={pending}
            onClick={() =>
              void update({ action: "remove", variant_id: item.variant_id })
            }
          >
            Remove
          </button>
        </form>
        <Link
          className="store-text-link"
          href={`/products/${item.slug}?replace=${item.variant_id}&quantity=${item.quantity}`}
        >
          Change colour / size ↗
        </Link>
      </div>
      <p className="bag-line-total">{formatLkr(item.line_total)}</p>
    </article>
  );
}
