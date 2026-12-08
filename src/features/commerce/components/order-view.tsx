"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatLkr } from "@/lib/money";
import type { CommerceOrder } from "../contracts";
import { commerceFetch, bagChanged } from "./client-api";
const label = (value: string) => value.replaceAll("_", " ");
export function OrderView({
  initial,
  accessCode = null,
  admin = false,
}: {
  initial: CommerceOrder;
  accessCode?: string | null;
  admin?: boolean;
}) {
  const [order, setOrder] = useState(initial),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [next, setNext] = useState("confirmed");
  useEffect(() => {
    if (admin) return;
    let active = true;
    const refresh = () =>
      void commerceFetch<{ order: CommerceOrder }>(
        `/orders/${initial.id}/status`,
      )
        .then((r) => {
          if (active) {
            setOrder(r.order);
            bagChanged();
          }
        })
        .catch(() => {
          if (active)
            setMessage(
              "Status could not be refreshed. Please reload before taking action.",
            );
        });
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [initial.id, admin]);
  async function change(cancel = false) {
    setBusy(true);
    setMessage("");
    try {
      const result = admin
        ? await commerceFetch<CommerceOrder>("/admin/api/commerce/status", {
            id: order.id,
            status: next,
          })
        : (
            await commerceFetch<{ order: CommerceOrder }>(
              `/orders/${order.id}/status`,
              {},
            )
          ).order;
      setOrder(result);
      bagChanged();
      if (cancel)
        setMessage(
          "The order was cancelled and its active stock hold released.",
        );
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "The change could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  const paid = order.payment_status === "paid",
    review =
      order.payment?.review_required ||
      order.payment_status === "refund_pending";
  return (
    <>
      <p className="store-eyebrow">{order.order_number}</p>
      <h1>
        {paid
          ? "Thank you. It’s in motion."
          : order.order_status === "cancelled"
            ? "Order cancelled."
            : "Your order, at a glance."}
      </h1>
      <div className="order-status-strip">
        <span>Fulfilment: {label(order.order_status)}</span>
        <span>Payment: {label(order.payment_status)}</span>
        <span>
          {order.fulfilment_method === "pickup"
            ? "Store pickup"
            : "Islandwide delivery"}
        </span>
      </div>
      {!paid && !order.invoice && (
        <p className="commerce-notice">
          {review
            ? "This payment needs store review. Stock and a paid invoice are not confirmed; contact LOHAS with your order number."
            : order.order_status === "cancelled"
              ? "No paid invoice has been issued for this order."
              : "Payment has not been verified. This confirmation does not prove payment."}
        </p>
      )}
      <p role="status" className="commerce-error">
        {message}
      </p>
      <div className="commerce-grid">
        <div>
          <section className="checkout-section">
            <h2>The pieces you chose</h2>
            {order.items.map((i, index) => (
              <div className="order-snapshot-item" key={index}>
                <div>
                  <h3>{i.product_name}</h3>
                  <p>
                    {i.brand_name ? `${i.brand_name} · ` : ""}
                    {i.colour_name} / {i.size_name}
                  </p>
                  <small>
                    SKU {i.sku} · Qty {i.quantity} · {formatLkr(i.unit_price)}{" "}
                    each
                  </small>
                </div>
                <strong>{formatLkr(i.line_total)}</strong>
              </div>
            ))}
          </section>
          <section className="checkout-section">
            <h2>
              {order.fulfilment_method === "pickup"
                ? "Collection details"
                : "Delivery details"}
            </h2>
            <p>
              {order.customer_name}
              <br />
              {order.email}
              <br />
              {order.phone}
            </p>
            <address>
              {Object.entries(order.shipping_address)
                .filter(([k]) => !["method"].includes(k))
                .map(([k, v]) =>
                  typeof v === "string" && v ? (
                    <span key={k}>
                      {v}
                      <br />
                    </span>
                  ) : null,
                )}
            </address>
          </section>
          {accessCode && (
            <details className="guest-access-details">
              <summary>Save your private order access</summary>
              <p>
                Keep this order ID and access code somewhere private. You’ll
                need both to reopen this order on another browser. They are not
                payment details.
              </p>
              <label>
                Order ID
                <input value={order.id} readOnly />
              </label>
              <label>
                Private access code
                <input value={accessCode} readOnly autoComplete="off" />
              </label>
              <Link className="store-text-link" href="/orders/access">
                Open another order ↗
              </Link>
            </details>
          )}
        </div>
        <aside className="order-summary">
          <h2>Order summary</h2>
          <dl>
            <div>
              <dt>Products subtotal</dt>
              <dd>{formatLkr(order.subtotal)}</dd>
            </div>
            <div>
              <dt>Promotion discount</dt>
              <dd>{formatLkr(order.discount_total)}</dd>
            </div>
            <div>
              <dt>Delivery / pickup</dt>
              <dd>{formatLkr(order.delivery_fee)}</dd>
            </div>
            <div className="summary-total">
              <dt>Total</dt>
              <dd>{formatLkr(order.grand_total)}</dd>
            </div>
          </dl>
          {order.invoice && (
            <a
              className="store-button"
              href={
                admin
                  ? `/admin/orders/${order.id}/invoice`
                  : `/orders/${order.id}/invoice`
              }
            >
              Download invoice ↧
            </a>
          )}
          {!admin &&
            order.payment?.redirect_url &&
            order.payment_status === "pending" &&
            order.order_status === "pending" && (
              <a
                className="store-button"
                href={order.payment.redirect_url}
                rel="noopener noreferrer"
              >
                Continue secure payment ↗
              </a>
            )}
          {!admin &&
            order.order_status === "pending" &&
            ["pending", "unpaid", "failed"].includes(order.payment_status) && (
              <button
                className="store-text-link"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Cancel this pending order and release its stock hold?",
                    )
                  )
                    void change(true);
                }}
              >
                Cancel pending order
              </button>
            )}
          <p>
            Stock: {order.reservation?.status ?? "No active hold"}
            {order.reservation?.expires_at && (
              <>
                <br />
                Hold deadline:{" "}
                {new Date(order.reservation.expires_at).toLocaleString(
                  "en-GB",
                  { timeZone: "Asia/Colombo" },
                )}{" "}
                (Sri Lanka)
              </>
            )}
          </p>
          {admin && (
            <div className="admin-order-controls">
              <label>
                Next fulfilment status
                <select value={next} onChange={(e) => setNext(e.target.value)}>
                  {[
                    "confirmed",
                    "rejected",
                    "processing",
                    "dispatched",
                    "delivered",
                    "completed",
                    "cancelled",
                  ].map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={busy}
                className="store-button"
                onClick={() => void change()}
              >
                {busy ? "Saving…" : "Update fulfilment"}
              </button>
              <p>
                Payment provider: {order.payment?.provider ?? "—"}
                <br />
                Reference: {order.payment?.reference ?? "Not yet received"}
              </p>
              {review && (
                <p className="commerce-error">
                  Payment/refund review required. Cancellation does not issue an
                  external refund or automatically return stock.
                </p>
              )}
            </div>
          )}
          <Link className="store-text-link" href="/contact">
            Contact LOHAS ↗
          </Link>
          {!admin && (
            <Link className="store-text-link" href="/shop">
              Continue exploring ↗
            </Link>
          )}
        </aside>
      </div>
    </>
  );
}
