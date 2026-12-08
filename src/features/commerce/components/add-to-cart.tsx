"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/features/catalogue/components/icons";
import { formatLkr } from "@/lib/money";
import type { Cart } from "../contracts";
import { commerceFetch, bagChanged } from "./client-api";
export function AddToCart({
  variantId,
  available,
  replaceVariant,
  initialQuantity = 1,
}: {
  variantId: string | null;
  available: number;
  replaceVariant?: string;
  initialQuantity?: number;
}) {
  const [quantity, setQuantity] = useState(initialQuantity),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [added, setAdded] = useState(false);
  async function submit() {
    if (!variantId) return;
    setPending(true);
    setMessage("");
    try {
      const result = await commerceFetch<{ cart: Cart }>("/api/commerce/cart", {
        action: replaceVariant ? "change" : "add",
        variant_id: variantId,
        quantity,
        ...(replaceVariant ? { previous_variant_id: replaceVariant } : {}),
      });
      bagChanged();
      setAdded(true);
      const item = result.cart.items.find((i) => i.variant_id === variantId);
      setMessage(
        `${replaceVariant ? "Bag updated" : "Added to your bag"}${item ? ` at ${formatLkr(item.unit_price)} per item` : ""}.`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
      setAdded(false);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="add-to-bag">
      <label htmlFor="bag-quantity">Quantity</label>
      <div>
        <input
          id="bag-quantity"
          type="number"
          inputMode="numeric"
          min={1}
          max={Math.min(100, available || 100)}
          value={quantity}
          onChange={(e) => setQuantity(Number(e.target.value))}
          disabled={!variantId || pending}
        />
        <button
          className="store-button"
          type="button"
          disabled={
            !variantId ||
            pending ||
            quantity < 1 ||
            !Number.isInteger(quantity) ||
            quantity > available
          }
          onClick={() => void submit()}
        >
          <Icon name="bag" />
          {pending
            ? "Updating bag…"
            : replaceVariant
              ? "Replace bag item"
              : "Add to bag"}
          <Icon name="arrow" />
        </button>
      </div>
      <p
        role="status"
        className={added ? "commerce-success" : "commerce-error"}
      >
        {message}
        {added && (
          <>
            {" "}
            <Link className="store-text-link" href="/cart">
              View your bag ↗
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
