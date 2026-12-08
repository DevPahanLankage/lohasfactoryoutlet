"use client";
import { useState } from "react";
import { commerceFetch } from "@/features/commerce/components/client-api";
export function ProfileForm({
  initial,
}: {
  initial: { full_name: string | null; phone: string | null };
}) {
  const [name, setName] = useState(initial.full_name ?? ""),
    [phone, setPhone] = useState(initial.phone ?? ""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="account-profile"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage("");
        try {
          await commerceFetch("/account/profile", { full_name: name, phone });
          setMessage("Profile saved.");
        } catch (e) {
          setMessage(
            e instanceof Error ? e.message : "Your profile could not be saved.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Your details</h2>
      <label>
        Full name
        <input
          aria-label="Profile full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          autoComplete="name"
          required
        />
      </label>
      <label>
        Phone number (optional)
        <input
          aria-label="Profile phone number"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          maxLength={32}
          autoComplete="tel"
          type="tel"
        />
      </label>
      <p role="status">{message}</p>
      <button className="store-button" disabled={busy}>
        {busy ? "Saving…" : "Save profile"}
      </button>
      <p>
        Changes apply to your profile. Existing orders retain the contact
        details saved at checkout.
      </p>
    </form>
  );
}
