"use client";
import { useEffect, useState } from "react";
import { commerceFetch } from "./client-api";
import { settingsInputSchema, type CommerceConfiguration } from "../contracts";
import { z } from "zod";
type Settings = z.infer<typeof settingsInputSchema>;
type Received = CommerceConfiguration & {
  zones: (CommerceConfiguration["zones"][number] & { is_active: boolean })[];
};
export function AdminCommerceSettings() {
  const [settings, setSettings] = useState<Settings | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  function receive(data: Received) {
    setSettings({
      default_delivery_fee: data.delivery_fee,
      pickup_instructions: data.pickup_instructions,
      reservation_seconds: data.reservation_seconds,
      zones: data.zones,
    });
  }
  useEffect(() => {
    void commerceFetch<Received>("/admin/api/commerce/settings")
      .then(receive)
      .catch((e) => setMessage(e.message));
  }, []);
  if (!settings)
    return <p role="status">{message || "Loading delivery configuration…"}</p>;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = settingsInputSchema.safeParse(settings);
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? "Check the configuration.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      receive(
        await commerceFetch<Received>(
          "/admin/api/commerce/settings",
          parsed.data,
        ),
      );
      setMessage("Settings saved. Existing order snapshots are unchanged.");
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Settings could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  function zone(index: number, field: string, value: unknown) {
    setSettings((s) =>
      s
        ? {
            ...s,
            zones: s.zones.map((v, i) =>
              i === index ? { ...v, [field]: value } : v,
            ),
          }
        : s,
    );
  }
  return (
    <form onSubmit={save} className="space-y-6">
      <section className="admin-card grid gap-5 md:grid-cols-2">
        <label>
          Default islandwide delivery fee (LKR)
          <input
            value={settings.default_delivery_fee}
            onChange={(e) =>
              setSettings({ ...settings, default_delivery_fee: e.target.value })
            }
            inputMode="decimal"
            required
          />
        </label>
        <label>
          Reservation duration (seconds, 60–1800)
          <input
            type="number"
            min={60}
            max={1800}
            value={settings.reservation_seconds}
            onChange={(e) =>
              setSettings({
                ...settings,
                reservation_seconds: Number(e.target.value),
              })
            }
          />
        </label>
        <label className="md:col-span-2">
          Pickup instructions
          <textarea
            rows={3}
            value={settings.pickup_instructions}
            onChange={(e) =>
              setSettings({ ...settings, pickup_instructions: e.target.value })
            }
            maxLength={2000}
          />
        </label>
        <p className="md:col-span-2 text-sm text-stone-500">
          Pickup costs LKR 0.00. District zones override the default. New
          settings apply to new orders; saved order fees and deadlines remain
          fixed.
        </p>
      </section>
      <section className="admin-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Delivery zones</h2>
          <button
            type="button"
            className="admin-button admin-secondary"
            onClick={() =>
              setSettings({
                ...settings,
                zones: [
                  ...settings.zones,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    districts: [""],
                    fee: settings.default_delivery_fee,
                    free_over: null,
                    is_active: true,
                  },
                ],
              })
            }
          >
            Add delivery zone
          </button>
        </div>
        {settings.zones.map((v, i) => (
          <fieldset
            key={v.id ?? i}
            className="grid gap-4 border-t border-stone-200 pt-5 md:grid-cols-2"
          >
            <legend className="text-sm font-semibold">Zone {i + 1}</legend>
            <label>
              Name
              <input
                aria-label={`Zone ${i + 1} name`}
                value={v.name}
                onChange={(e) => zone(i, "name", e.target.value)}
              />
            </label>
            <label>
              Districts (comma separated)
              <input
                aria-label={`Zone ${i + 1} districts`}
                value={v.districts.join(",")}
                onChange={(e) =>
                  zone(i, "districts", e.target.value.split(","))
                }
              />
            </label>
            <label>
              Delivery fee (LKR)
              <input
                aria-label={`Zone ${i + 1} fee`}
                value={v.fee}
                onChange={(e) => zone(i, "fee", e.target.value)}
                inputMode="decimal"
              />
            </label>
            <label>
              Free delivery from (LKR, optional)
              <input
                aria-label={`Zone ${i + 1} free delivery threshold`}
                value={v.free_over ?? ""}
                onChange={(e) => zone(i, "free_over", e.target.value || null)}
                inputMode="decimal"
              />
            </label>
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={v.is_active}
                onChange={(e) => zone(i, "is_active", e.target.checked)}
              />
              Zone active
            </label>
          </fieldset>
        ))}
        {!settings.zones.length && (
          <p className="text-sm text-stone-500">
            No district overrides. The default applies islandwide.
          </p>
        )}
      </section>
      <p role="status" className="text-sm">
        {message}
      </p>
      <button className="admin-button" disabled={busy}>
        {busy ? "Saving…" : "Save delivery settings"}
      </button>
    </form>
  );
}
