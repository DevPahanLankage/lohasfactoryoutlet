"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { commerceFetch } from "@/features/commerce/components/client-api";
import {
  storeDataSchema,
  promotionState,
  days,
  sectionContentSchema,
  type StoreData,
  type Promotion,
  type Section,
  type Banner,
  type Business,
} from "../contracts";

type Kind = "promotions" | "homepage" | "banners" | "settings";
type Save = (payload: unknown, remove?: boolean) => Promise<void>;
const sriLanka = (value: string | null) =>
  value
    ? new Date(value)
        .toLocaleString("sv-SE", { timeZone: "Asia/Colombo" })
        .slice(0, 16)
        .replace(" ", "T")
    : "";
const instant = (value: string) =>
  value ? new Date(`${value}:00+05:30`).toISOString() : null;
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="management-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Input({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <Field label={label}>
      <input
        aria-label={label}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
function Toggle({
  value,
  onChange,
  label = "Active",
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <label className="management-check">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
function Choices({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: { id: string; name: string }[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset className="management-choices">
      <legend>{label}</legend>
      {!choices.length && <p>No eligible records yet.</p>}
      {choices.map((c) => (
        <label key={c.id}>
          <input
            type="checkbox"
            checked={value.includes(c.id)}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? [...value, c.id]
                  : value.filter((v) => v !== c.id),
              )
            }
          />
          {c.name}
        </label>
      ))}
    </fieldset>
  );
}
function Description({
  value,
  onChange,
  label = "Description",
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  return (
    <Field label={label}>
      <textarea
        aria-label={label}
        rows={4}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
export function StoreManager({ kind }: { kind: Kind }) {
  const [data, setData] = useState<StoreData | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  async function reload() {
    const d = storeDataSchema.parse(
      await commerceFetch("/admin/api/store/data"),
    );
    setData(d);
    return d;
  }
  useEffect(() => {
    let active = true;
    void commerceFetch("/admin/api/store/data")
      .then((raw) => {
        if (active) setData(storeDataSchema.parse(raw));
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const operation =
    kind === "promotions"
      ? "promotion"
      : kind === "homepage"
        ? "section"
        : kind === "banners"
          ? "banner"
          : "settings";
  async function save(payload: unknown, remove = false) {
    setBusy(true);
    setMessage("");
    try {
      await commerceFetch(`/admin/api/store/${operation}`, { payload, remove });
      await reload();
      setSelected(null);
      setMessage(
        remove
          ? "Deleted successfully."
          : "Saved successfully. Public pages read the current configuration.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }
  async function move(id: string, direction: number) {
    if (!data) return;
    const list = kind === "homepage" ? data.sections : data.banners,
      index = list.findIndex((v) => v.id === id),
      ids = list.map((v) => v.id);
    const next = index + direction;
    if (next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next]!, ids[index]!];
    setBusy(true);
    try {
      await commerceFetch(
        `/admin/api/store/${kind === "homepage" ? "section_order" : "banner_order"}`,
        { payload: { ids } },
      );
      await reload();
      setMessage("Order saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Order could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <section className="admin-card">
        <p role="status">{message || "Loading store management…"}</p>
        {message && (
          <button
            className="admin-button"
            onClick={() => {
              setMessage("");
              setRetry((v) => v + 1);
            }}
          >
            Retry loading
          </button>
        )}
      </section>
    );
  const list =
    kind === "promotions"
      ? data.promotions
      : kind === "homepage"
        ? data.sections
        : data.banners;
  const initial = selected ? list.find((v) => v.id === selected) : null;
  return (
    <div className="management">
      <p role="status" className="management-feedback">
        {message}
      </p>
      <button
        type="button"
        className="admin-button admin-secondary"
        disabled={busy}
        onClick={() => {
          setData(null);
          setSelected(null);
          setRetry((v) => v + 1);
          setMessage("");
        }}
      >
        Reload latest records
      </button>
      {kind === "settings" ? (
        <BusinessEditor
          key={data.settings.updated_at}
          value={data.settings}
          save={save}
          busy={busy}
        />
      ) : (
        <>
          <div className="management-toolbar">
            <button
              className="admin-button"
              disabled={busy}
              onClick={() => {
                setSelected("new");
                setMessage("");
              }}
            >
              Create {operation}
            </button>
            {kind === "promotions" && (
              <Link href="/offers" target="_blank" className="underline">
                View public offers
              </Link>
            )}
            {kind === "homepage" && (
              <Link href="/" target="_blank" className="underline">
                View homepage
              </Link>
            )}
          </div>
          {!list.length && (
            <section className="admin-card">
              <h2>No {kind} configured.</h2>
              {kind === "homepage" && (
                <button
                  type="button"
                  className="admin-button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setMessage("");
                    try {
                      await commerceFetch(
                        "/admin/api/store/homepage_defaults",
                        { payload: {} },
                      );
                      await reload();
                      setMessage(
                        "Existing homepage collections are ready to customize.",
                      );
                    } catch (e) {
                      setMessage(
                        e instanceof Error
                          ? e.message
                          : "Setup failed. Please reload.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Customize existing homepage sections
                </button>
              )}
              <p>
                {kind === "homepage"
                  ? "The homepage uses its default collections until you save a section. Once configured, only active sections appear."
                  : "Create the first record when the business is ready."}
              </p>
            </section>
          )}
          <div className="management-layout">
            <div className="management-list">
              {list.map((record, i) => (
                <section className="admin-card" key={record.id}>
                  <h2>{"name" in record ? record.name : record.title}</h2>
                  <p>
                    {kind === "promotions"
                      ? promotionState(record as Promotion)
                      : record.is_active
                        ? "Active"
                        : "Inactive"}
                    {"redemptions" in record
                      ? ` · ${record.redemptions} committed/live redemptions`
                      : ""}
                  </p>
                  <button
                    className="admin-button admin-secondary"
                    disabled={busy}
                    onClick={() => {
                      setSelected(record.id);
                      setMessage("");
                    }}
                  >
                    Edit {"name" in record ? record.name : record.title}
                  </button>
                  {kind !== "promotions" && (
                    <div className="management-toolbar">
                      <button
                        aria-label={`Move ${"title" in record ? record.title : "record"} up`}
                        disabled={busy || i === 0}
                        onClick={() => void move(record.id, -1)}
                      >
                        Move up
                      </button>
                      <button
                        aria-label={`Move ${"title" in record ? record.title : "record"} down`}
                        disabled={busy || i === list.length - 1}
                        onClick={() => void move(record.id, 1)}
                      >
                        Move down
                      </button>
                    </div>
                  )}
                </section>
              ))}
            </div>
            {selected && (
              <section className="admin-card management-editor" key={selected}>
                <h2>
                  {initial ? "Edit" : "Create"} {operation}
                </h2>
                <button
                  className="management-close"
                  type="button"
                  disabled={busy}
                  onClick={() => setSelected(null)}
                >
                  Close editor
                </button>
                {kind === "promotions" ? (
                  <PromotionEditor
                    initial={initial as Promotion | null}
                    data={data}
                    save={save}
                    busy={busy}
                  />
                ) : kind === "homepage" ? (
                  <SectionEditor
                    initial={initial as Section | null}
                    data={data}
                    save={save}
                    busy={busy}
                  />
                ) : (
                  <BannerEditor
                    initial={
                      initial as (Banner & { has_image: boolean }) | null
                    }
                    save={save}
                    busy={busy}
                    refresh={reload}
                  />
                )}
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function PromotionEditor({
  initial,
  data,
  save,
  busy,
}: {
  initial: Promotion | null;
  data: StoreData;
  save: Save;
  busy: boolean;
}) {
  const [p, set] = useState<Promotion>(
    () =>
      initial ?? {
        id: crypto.randomUUID(),
        code: "",
        name: "",
        description: "",
        kind: "percentage",
        fixed_amount: null,
        percentage: "10",
        minimum_subtotal: "0.00",
        maximum_discount: null,
        max_redemptions: null,
        starts_at: new Date().toISOString(),
        ends_at: new Date(Date.now() + 7 * 86400000).toISOString(),
        is_active: false,
        product_ids: [],
      },
  );
  const field = <K extends keyof Promotion>(key: K, value: Promotion[K]) =>
    set((v) => ({ ...v, [key]: value }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(p);
      }}
      className="management-form"
    >
      <p>
        Dates use Sri Lanka time (UTC+05:30). Monetary amounts need two
        decimals, e.g. 500.00.
      </p>
      <div className="management-fields">
        <Input
          label="Promotion name"
          value={p.name}
          onChange={(v) => field("name", v)}
        />
        <Input
          label="Promotion code"
          value={p.code}
          onChange={(v) => field("code", v.toUpperCase())}
        />
      </div>
      <Description
        value={p.description}
        onChange={(v) => field("description", v)}
      />
      <Field label="Discount type">
        <select
          aria-label="Discount type"
          value={p.kind}
          onChange={(e) => field("kind", e.target.value as Promotion["kind"])}
        >
          <option value="percentage">Percentage</option>
          <option value="fixed">Fixed amount (LKR)</option>
        </select>
      </Field>
      {p.kind === "percentage" ? (
        <Input
          label="Percentage discount"
          value={p.percentage ?? ""}
          onChange={(v) => field("percentage", v)}
        />
      ) : (
        <Input
          label="Fixed discount (LKR)"
          value={p.fixed_amount ?? ""}
          onChange={(v) => field("fixed_amount", v)}
        />
      )}
      <div className="management-fields">
        <Input
          label="Minimum subtotal (LKR)"
          value={p.minimum_subtotal}
          onChange={(v) => field("minimum_subtotal", v)}
        />
        <Input
          label="Maximum discount (LKR, optional)"
          value={p.maximum_discount ?? ""}
          onChange={(v) => field("maximum_discount", v || null)}
        />
        <Input
          label="Usage limit (optional)"
          value={p.max_redemptions?.toString() ?? ""}
          onChange={(v) => field("max_redemptions", v ? Number(v) : null)}
          type="number"
        />
        <Input
          label="Starts at (Sri Lanka)"
          type="datetime-local"
          value={sriLanka(p.starts_at)}
          onChange={(v) => {
            if (v) field("starts_at", instant(v)!);
          }}
        />
        <Input
          label="Ends at (Sri Lanka)"
          type="datetime-local"
          value={sriLanka(p.ends_at)}
          onChange={(v) => {
            if (v) field("ends_at", instant(v)!);
          }}
        />
      </div>
      <Choices
        label="Applicable products (none selected means store-wide)"
        choices={data.products}
        value={p.product_ids}
        onChange={(v) => field("product_ids", v)}
      />
      <p>
        Product scope uses the existing discount engine. Category and brand
        eligibility are not separate promotion rules in this schema.
      </p>
      <Toggle
        label="Promotion active"
        value={p.is_active}
        onChange={(v) => field("is_active", v)}
      />
      <aside className="management-preview">
        <p>Customer preview · {promotionState(p)}</p>
        <h3>{p.name || "Your promotion name"}</h3>
        <p>{p.description}</p>
        <strong>{p.code || "CODE"}</strong>
        <p>
          {p.kind === "percentage"
            ? `${p.percentage ?? 0}% discount`
            : `LKR ${p.fixed_amount ?? "0.00"} discount`}{" "}
          · {p.product_ids.length ? "Selected products" : "Store-wide"}
        </p>
        <p>
          Minimum LKR {p.minimum_subtotal}. Eligibility and limits are checked
          in checkout.
        </p>
      </aside>
      <button className="admin-button" disabled={busy}>
        {busy ? "Saving…" : "Save promotion"}
      </button>
      {initial && p.is_active && (
        <button
          type="button"
          disabled={busy}
          className="admin-button admin-secondary"
          onClick={() => {
            if (
              confirm(
                "Deactivate this promotion? Existing order snapshots are retained.",
              )
            )
              void save({ ...p, is_active: false });
          }}
        >
          Deactivate promotion
        </button>
      )}
    </form>
  );
}
function SectionEditor({
  initial,
  data,
  save,
  busy,
}: {
  initial: Section | null;
  data: StoreData;
  save: Save;
  busy: boolean;
}) {
  const [s, set] = useState<Section>(
    () =>
      initial ?? {
        id: crypto.randomUUID(),
        key: "",
        title: "",
        kind: "product_collection",
        content: sectionContentSchema.parse({ collection: "new-arrivals" }),
        sort_order: data.sections.length,
        is_active: true,
      },
  );
  const content = <K extends keyof Section["content"]>(
    key: K,
    value: Section["content"][K],
  ) => set((s) => ({ ...s, content: { ...s.content, [key]: value } }));
  return (
    <form
      className="management-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save(s);
      }}
    >
      <Input
        label="Section key"
        value={s.key}
        onChange={(key) => set({ ...s, key })}
      />
      <p>
        Use featured-brands for a brand strip, or a unique key for another
        section. The fixed editorial hero and store visit block are retained.
      </p>
      <Input
        label="Section title"
        value={s.title}
        onChange={(title) => set({ ...s, title })}
      />
      <Field label="Section type">
        <select
          aria-label="Section type"
          value={s.kind}
          onChange={(e) =>
            set({ ...s, kind: e.target.value as Section["kind"] })
          }
        >
          <option value="product_collection">Product collection</option>
          <option value="category">Category collection</option>
          <option value="text">Text / featured brands</option>
        </select>
      </Field>
      <Description
        label="Section description"
        value={s.content.body}
        onChange={(v) => content("body", v)}
      />
      <Field label="Product collection">
        <select
          aria-label="Product collection"
          value={s.content.collection}
          onChange={(e) =>
            content(
              "collection",
              e.target.value as Section["content"]["collection"],
            )
          }
        >
          {[
            "",
            "new-arrivals",
            "featured-products",
            "exclusive-deals",
            "limited-stock",
            "best-sellers",
          ].map((c) => (
            <option key={c} value={c}>
              {c || "All products"}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Category">
        <select
          aria-label="Category"
          value={s.content.category}
          onChange={(e) => content("category", e.target.value)}
        >
          <option value="">Any category</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Brand">
        <select
          aria-label="Brand"
          value={s.content.brand}
          onChange={(e) => content("brand", e.target.value)}
        >
          <option value="">Any brand</option>
          {data.brands.map((b) => (
            <option key={b.id} value={b.slug}>
              {b.name}
            </option>
          ))}
        </select>
      </Field>
      <Input
        label="Display limit (1–12)"
        type="number"
        value={String(s.content.limit)}
        onChange={(v) => content("limit", Number(v))}
      />
      <Choices
        label="Curated products (optional, published products only appear publicly)"
        choices={data.products}
        value={s.content.product_ids}
        onChange={(v) => content("product_ids", v)}
      />
      <Choices
        label="Featured brands (none means all active brands)"
        choices={data.brands}
        value={s.content.brand_ids}
        onChange={(v) => content("brand_ids", v)}
      />
      <Toggle
        label="Section visible"
        value={s.is_active}
        onChange={(is_active) => set({ ...s, is_active })}
      />
      <aside className="management-preview">
        <h3>{s.title || "Section title"}</h3>
        <p>{s.content.body}</p>
        <p>
          {s.content.limit} items · {s.is_active ? "Visible" : "Hidden"}
        </p>
      </aside>
      <button className="admin-button" disabled={busy}>
        {busy ? "Saving…" : "Save section"}
      </button>
      {initial && (
        <button
          className="admin-button admin-secondary"
          type="button"
          disabled={busy}
          onClick={() => {
            if (confirm("Delete this homepage section?")) void save(s, true);
          }}
        >
          Delete section
        </button>
      )}
    </form>
  );
}
function BannerEditor({
  initial,
  save,
  busy,
  refresh,
}: {
  initial: (Banner & { has_image: boolean }) | null;
  save: Save;
  busy: boolean;
  refresh: () => Promise<StoreData>;
}) {
  const [b, set] = useState<Banner>(
      () =>
        initial ?? {
          id: crypto.randomUUID(),
          title: "",
          description: "",
          alt_text: "",
          link_path: "/shop",
          starts_at: null,
          ends_at: null,
          sort_order: 0,
          is_active: false,
        },
    ),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  async function upload(file: File) {
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.set("id", b.id);
      form.set("image", file);
      const r = await fetch("/admin/api/store/upload", {
        method: "POST",
        body: form,
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      const latest = await refresh();
      const saved = latest.banners.find((v) => v.id === b.id);
      if (saved) set((v) => ({ ...v, updated_at: saved.updated_at }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }
  return (
    <form
      className="management-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save(b);
      }}
    >
      <Input
        label="Banner title"
        value={b.title}
        onChange={(title) => set({ ...b, title })}
      />
      <Description
        label="Banner supporting text"
        value={b.description}
        onChange={(description) => set({ ...b, description })}
      />
      <Input
        label="Image alternative text"
        value={b.alt_text}
        onChange={(alt_text) => set({ ...b, alt_text })}
      />
      <Input
        label="Destination path"
        value={b.link_path ?? ""}
        onChange={(link_path) => set({ ...b, link_path: link_path || null })}
      />
      <div className="management-fields">
        <Input
          label="Banner starts at (Sri Lanka, optional)"
          type="datetime-local"
          value={sriLanka(b.starts_at)}
          onChange={(v) => set({ ...b, starts_at: instant(v) })}
        />
        <Input
          label="Banner ends at (Sri Lanka, optional)"
          type="datetime-local"
          value={sriLanka(b.ends_at)}
          onChange={(v) => set({ ...b, ends_at: instant(v) })}
        />
      </div>
      <Toggle
        label="Banner active"
        value={b.is_active}
        onChange={(is_active) => set({ ...b, is_active })}
      />
      <p>
        Save a draft first, then upload its image. One responsive image is
        supported by the existing banner architecture. JPEG, PNG, WebP or AVIF,
        up to 8 MB.
      </p>
      {initial && (
        <Field label="Upload or replace banner image">
          <input
            aria-label="Upload or replace banner image"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={uploading || busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
        </Field>
      )}
      <p role="status">
        {uploading ? "Uploading and validating image…" : error}
      </p>
      <aside className="management-preview">
        {initial?.has_image && (
          <Image
            unoptimized
            src={`/admin/api/store/banner/${b.id}/image?v=${encodeURIComponent(initial.updated_at ?? "")}`}
            width={600}
            height={300}
            alt={b.alt_text}
          />
        )}
        <h3>{b.title || "Banner title"}</h3>
        <p>{b.description}</p>
        <p>Destination: {b.link_path || "No link"}</p>
        <p>
          {promotionState({
            ...b,
            starts_at: b.starts_at ?? "1970-01-01T00:00:00Z",
            ends_at: b.ends_at ?? "9999-01-01T00:00:00Z",
          })}{" "}
          · Sri Lanka schedule
        </p>
      </aside>
      <button className="admin-button" disabled={busy || uploading}>
        {busy ? "Saving…" : "Save banner"}
      </button>
      {initial && (
        <button
          className="admin-button admin-secondary"
          type="button"
          disabled={busy || uploading}
          onClick={() => {
            if (
              confirm(
                "Delete this banner and queue its image for safe cleanup?",
              )
            )
              void save(b, true);
          }}
        >
          Delete banner
        </button>
      )}
    </form>
  );
}
function BusinessEditor({
  value,
  save,
  busy,
}: {
  value: Business;
  save: Save;
  busy: boolean;
}) {
  const [s, set] = useState(value);
  const field = <K extends keyof Business>(key: K, value: Business[K]) =>
    set((s) => ({ ...s, [key]: value }));
  return (
    <form
      className="admin-card management-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save(s);
      }}
    >
      <h2>Business & public content</h2>
      <p>
        Leave optional information blank until the business supplies it.
        Existing paid order and invoice snapshots are unchanged.
      </p>
      <div className="management-fields">
        {(
          [
            ["business_name", "Store name"],
            ["phone", "Store phone"],
            ["address", "Physical address"],
            ["email", "Contact email (optional)"],
            ["whatsapp_phone", "WhatsApp number (blank uses store phone)"],
            ["maps_url", "Google Maps URL (optional)"],
            ["instagram_url", "Instagram URL (optional)"],
            ["facebook_url", "Facebook URL (optional)"],
          ] as const
        ).map(([key, label]) => (
          <Input
            key={key}
            label={label}
            value={s[key] ?? ""}
            onChange={(v) => field(key, v)}
          />
        ))}
      </div>
      <fieldset>
        <legend>Opening hours · Sri Lanka time</legend>
        {days.map((day) => {
          const h = s.opening_hours[day] ?? {
            state: "unknown" as const,
            opens: "",
            closes: "",
          };
          return (
            <div className="management-hours" key={day}>
              <Field label={day}>
                <select
                  aria-label={`${day} opening status`}
                  value={h.state}
                  onChange={(e) =>
                    field("opening_hours", {
                      ...s.opening_hours,
                      [day]: { ...h, state: e.target.value as typeof h.state },
                    })
                  }
                >
                  <option value="unknown">Not supplied</option>
                  <option value="closed">Closed</option>
                  <option value="open">Open</option>
                </select>
              </Field>
              {h.state === "open" && (
                <>
                  <Input
                    label={`${day} opens`}
                    type="time"
                    value={h.opens}
                    onChange={(v) =>
                      field("opening_hours", {
                        ...s.opening_hours,
                        [day]: { ...h, opens: v },
                      })
                    }
                  />
                  <Input
                    label={`${day} closes`}
                    type="time"
                    value={h.closes}
                    onChange={(v) =>
                      field("opening_hours", {
                        ...s.opening_hours,
                        [day]: { ...h, closes: v },
                      })
                    }
                  />
                </>
              )}
            </div>
          );
        })}
      </fieldset>
      <Input
        label="About page title (optional)"
        value={s.about_title ?? ""}
        onChange={(v) => field("about_title", v)}
      />
      <Description
        label="About page content (plain text)"
        value={s.about_body ?? ""}
        onChange={(v) => field("about_body", v)}
      />
      <Input
        label="Contact page title (optional)"
        value={s.contact_title ?? ""}
        onChange={(v) => field("contact_title", v)}
      />
      <Description
        label="Contact page content (plain text)"
        value={s.contact_body ?? ""}
        onChange={(v) => field("contact_body", v)}
      />
      <button className="admin-button" disabled={busy}>
        {busy ? "Saving…" : "Save business details"}
      </button>
    </form>
  );
}
