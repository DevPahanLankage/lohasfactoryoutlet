"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { commerceFetch } from "./client-api";
export function OrderAccess() {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    router = useRouter();
  return (
    <form
      className="order-access-form"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        setBusy(true);
        setMessage("");
        void commerceFetch<{ url: string }>("/api/commerce/access", {
          order_id: values.get("order_id"),
          code: values.get("code"),
        })
          .then((r) => router.push(r.url))
          .catch((e) => setMessage(e.message))
          .finally(() => setBusy(false));
      }}
    >
      <label>
        Private order ID
        <input name="order_id" required autoComplete="off" maxLength={36} />
      </label>
      <label>
        Private access code
        <input
          name="code"
          type="password"
          required
          autoComplete="off"
          minLength={43}
          maxLength={43}
        />
      </label>
      <p className="commerce-error" role="alert">
        {message}
      </p>
      <button className="store-button" disabled={busy}>
        {busy ? "Checking access…" : "Open your order ↗"}
      </button>
      <p>
        Use the private details saved from your confirmation page. An order
        number alone cannot open a guest order.
      </p>
    </form>
  );
}
