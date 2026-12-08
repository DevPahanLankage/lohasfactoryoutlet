"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatLkr } from "@/lib/money";
import {
  checkoutFieldsSchema,
  type CheckoutFields,
  type Cart,
  type Quote,
  type CommerceConfiguration,
} from "../contracts";
import { commerceFetch } from "./client-api";
const empty: CheckoutFields = {
  full_name: "",
  email: "",
  phone: "",
  method: "pickup",
  line1: "",
  line2: "",
  city: "",
  district: "",
  postal_code: "",
  instructions: "",
  code: "",
};
export function CheckoutForm() {
  const [form, setForm] = useState(empty),
    [cart, setCart] = useState<Cart | null>(null),
    [config, setConfig] = useState<
      (CommerceConfiguration & { payment_available: boolean }) | null
    >(null),
    [signedIn, setSignedIn] = useState(false),
    [quote, setQuote] = useState<Quote | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [errors, setErrors] = useState<Record<string, string[] | undefined>>({}),
    [accepted, setAccepted] = useState(false),
    [checkoutKey] = useState(() => crypto.randomUUID()),
    router = useRouter();
  useEffect(() => {
    let active = true;
    void Promise.all([
      commerceFetch<{ cart: Cart | null; signedIn: boolean }>(
        "/api/commerce/cart",
        { action: "resolve" },
      ),
      commerceFetch<CommerceConfiguration & { payment_available: boolean }>(
        "/api/commerce/configuration",
      ),
    ])
      .then(async ([bag, settings]) => {
        if (!active) return;
        setCart(bag.cart);
        setSignedIn(bag.signedIn);
        setConfig(settings);
        if (
          bag.cart &&
          !bag.cart.items.some((i) => i.issue) &&
          !bag.cart.pending_order
        ) {
          const q = await commerceFetch<Quote>("/api/commerce/quote", {
            fulfilment: { method: "pickup", district: "" },
            code: "",
          });
          if (active) setQuote(q);
        }
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  function field(key: keyof CheckoutFields, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    if (["method", "district", "code"].includes(key)) {
      setQuote(null);
      setAccepted(false);
    }
  }
  async function review() {
    setMessage("");
    setBusy(true);
    try {
      const parsed = checkoutFieldsSchema.safeParse(form);
      if (!parsed.success) {
        setErrors(parsed.error.flatten().fieldErrors);
        setMessage("Check the highlighted details before continuing.");
        return;
      }
      setErrors({});
      const next = await commerceFetch<Quote>("/api/commerce/quote", {
        fulfilment: { method: form.method, district: form.district },
        code: form.code,
      });
      setQuote(next);
      setAccepted(false);
      setMessage("Your total is up to date. Review it before continuing.");
    } catch (e) {
      setQuote(null);
      setMessage(
        e instanceof Error ? e.message : "The total could not be checked.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = checkoutFieldsSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      setMessage("Check the highlighted details.");
      return;
    }
    if (!quote || !accepted) {
      setMessage("Review and accept your current total.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await commerceFetch<{ url: string }>(
        "/api/commerce/checkout",
        {
          ...form,
          checkout_key: checkoutKey,
          quote_key: quote.quote_key,
          accept_totals: accepted,
        },
      );
      router.push(result.url);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Checkout could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  }
  const input = (
    key: keyof CheckoutFields,
    label: string,
    type = "text",
    optional = false,
  ) => (
    <label className="checkout-field" htmlFor={`checkout-${key}`}>
      {label}
      {optional && <span> · optional</span>}
      <input
        id={`checkout-${key}`}
        aria-label={label}
        type={type}
        value={form[key]}
        onChange={(e) => field(key, e.target.value)}
        autoComplete={
          (
            {
              full_name: "name",
              email: "email",
              phone: "tel",
              line1: "address-line1",
              line2: "address-line2",
              city: "address-level2",
              district: "address-level1",
              postal_code: "postal-code",
            } as Record<string, string>
          )[key] ?? "off"
        }
        maxLength={
          key === "instructions"
            ? 1000
            : key === "email"
              ? 254
              : key === "line1" || key === "line2"
                ? 300
                : 200
        }
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `error-${key}` : undefined}
      />
      {errors[key] && (
        <small id={`error-${key}`} className="commerce-error">
          {errors[key]![0]}
        </small>
      )}
    </label>
  );
  if (loading)
    return (
      <p className="commerce-loading" role="status">
        Preparing your checkout…
      </p>
    );
  if (!cart?.items.length)
    return (
      <div className="store-empty">
        <h2>Your bag is waiting.</h2>
        <p>{message || "Choose a piece before continuing to checkout."}</p>
        <Link href="/shop" className="store-button">
          Explore the collection ↗
        </Link>
      </div>
    );
  if (cart.pending_order)
    return (
      <div className="store-empty">
        <h2>An order is already in progress.</h2>
        <p>Return to your bag to resume or cancel it safely.</p>
        <Link href="/cart" className="store-button">
          View your bag ↗
        </Link>
      </div>
    );
  return (
    <form onSubmit={submit} className="checkout-form" noValidate>
      <div role="alert" className="commerce-notice">
        Online payment is{" "}
        {config?.payment_available
          ? "available through the configured secure gateway."
          : "being prepared. You can review your details and total, but no order or payment can be placed yet."}
      </div>
      <p role="status" className="commerce-error">
        {message}
      </p>
      <div className="commerce-grid">
        <div>
          <section className="checkout-section">
            <div className="checkout-section-title">
              <span>01</span>
              <h2>Your details</h2>
            </div>
            {!signedIn && (
              <p>
                Continue as a guest,{" "}
                <Link href="/login?next=/checkout" className="store-text-link">
                  sign in
                </Link>{" "}
                or{" "}
                <Link
                  href="/register?next=/checkout"
                  className="store-text-link"
                >
                  create an account
                </Link>
                . Your bag stays with you.
              </p>
            )}
            <div className="checkout-fields">
              {input("full_name", "Full name")}
              {input("phone", "Phone number", "tel")}
              {input("email", "Email address", "email")}
            </div>
          </section>
          <section className="checkout-section">
            <div className="checkout-section-title">
              <span>02</span>
              <h2>How it reaches you</h2>
            </div>
            <fieldset className="fulfilment-options">
              <legend className="sr-only">Fulfilment method</legend>
              <label>
                <input
                  type="radio"
                  name="method"
                  value="pickup"
                  checked={form.method === "pickup"}
                  onChange={() => field("method", "pickup")}
                />
                <span>
                  <strong>Store pickup</strong>
                  <small>LOHAS Factory Outlet, Kadawatha · LKR 0.00</small>
                </span>
              </label>
              <label>
                <input
                  type="radio"
                  name="method"
                  value="delivery"
                  checked={form.method === "delivery"}
                  onChange={() => field("method", "delivery")}
                />
                <span>
                  <strong>Islandwide delivery</strong>
                  <small>
                    Default{" "}
                    {config ? formatLkr(config.delivery_fee) : "delivery rate"};
                    district rates may apply.
                  </small>
                </span>
              </label>
            </fieldset>
            {form.method === "pickup" ? (
              <p className="commerce-notice">
                {config?.pickup_instructions ||
                  "Collection details will be confirmed by the store. Please wait for confirmation before travelling."}
              </p>
            ) : (
              <div className="checkout-fields">
                {input("line1", "Address line 1")}
                {input("line2", "Address line 2", "text", true)}
                {input("city", "City")}
                {input("district", "District")}
                {input("postal_code", "Postal code", "text", true)}
                {input("instructions", "Delivery instructions", "text", true)}
              </div>
            )}
          </section>
          <section className="checkout-section">
            <div className="checkout-section-title">
              <span>03</span>
              <h2>Review & payment</h2>
            </div>
            <div className="promotion-input">
              {input("code", "Promotion code", "text", true)}
            </div>
            <button
              className="store-button"
              type="button"
              disabled={busy || cart.items.some((i) => i.issue !== null)}
              onClick={() => void review()}
            >
              {busy ? "Checking…" : "Review current total"}
            </button>
            {cart.items.some((i) => i.issue) && (
              <p className="commerce-error">
                Your bag needs attention.{" "}
                <Link href="/cart">Review changed prices or stock.</Link>
              </p>
            )}
            <p>
              Payment will take place on the selected provider’s secure hosted
              page. LOHAS will not collect card details. An order is paid only
              after server verification.
            </p>
          </section>
        </div>
        <aside className="order-summary">
          <p className="store-eyebrow">Your considered selection</p>
          <h2>Order summary</h2>
          <div className="checkout-summary-items">
            {cart.items.map((i) => (
              <div key={i.variant_id}>
                <span>
                  {i.name}
                  <small>
                    {i.colour} / {i.size} · Qty {i.quantity}
                  </small>
                </span>
                <span>{formatLkr(i.line_total)}</span>
              </div>
            ))}
          </div>
          <dl>
            <div>
              <dt>Products subtotal</dt>
              <dd>{formatLkr(quote?.subtotal ?? cart.subtotal)}</dd>
            </div>
            <div>
              <dt>Promotion discount</dt>
              <dd>
                {quote ? formatLkr(quote.discount_total) : "Review required"}
              </dd>
            </div>
            <div>
              <dt>{form.method === "pickup" ? "Store pickup" : "Delivery"}</dt>
              <dd>
                {quote ? formatLkr(quote.delivery_fee) : "Review required"}
              </dd>
            </div>
            <div className="summary-total">
              <dt>Total · LKR</dt>
              <dd>{quote ? formatLkr(quote.grand_total) : "—"}</dd>
            </div>
          </dl>
          <label className="accept-total">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              disabled={!quote || busy}
            />
            <span>
              I have reviewed the items, fulfilment details and current total.
            </span>
          </label>
          <button
            className="store-button"
            disabled={busy || !accepted || !quote || !config?.payment_available}
          >
            {busy
              ? "Preparing secure payment…"
              : config?.payment_available
                ? "Continue to secure payment ↗"
                : "Online payments coming soon"}
          </button>
          <p>
            No cash on delivery or bank-transfer checkout. For product
            questions,{" "}
            <Link href="/contact" className="store-text-link">
              contact LOHAS
            </Link>
            .
          </p>
          <Link className="store-text-link" href="/cart">
            ← Return to your bag
          </Link>
        </aside>
      </div>
    </form>
  );
}
