"use client";

import { cloneElement, isValidElement, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { saveProduct, deleteProduct } from "../server/actions";
import {
  discountPercentage,
  normalizePrice,
  productInputSchema,
  slugify,
  type ProductInput,
} from "../schemas";
import type { CatalogueData, ProductRow } from "../contracts";
import { formatLkr } from "@/lib/money";

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="block space-y-2">
      <span className="block font-medium">{label}</span>
      {isValidElement<{ "aria-label"?: string }>(children)
        ? cloneElement(children, { "aria-label": label })
        : children}
      {hint && <span className="block text-xs leading-5 text-stone-400">{hint}</span>}
    </label>
  );
}
function makeVariant(colour: string, size: string) {
  const id = crypto.randomUUID();
  return {
    id,
    colour_id: colour,
    size_id: size,
    sku: `LH-${id.replaceAll("-", "").slice(0, 20).toUpperCase()}`,
    stock_on_hand: 0,
    expected_stock: null,
    is_active: true,
  };
}
export function ProductEditor({
  product,
  data,
}: {
  product: ProductRow | null;
  data: CatalogueData;
}) {
  const router = useRouter(),
    [pending, start] = useTransition(),
    [message, setMessage] = useState(""),
    [preview, setPreview] = useState(false);
  const previewDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (preview) previewDialog.current?.showModal();
  }, [preview]);
  const [form, setForm] = useState<ProductInput>(() => ({
    id: product?.id ?? null,
    revision: product?.revision ?? null,
    name: product?.name ?? "",
    slug: product?.slug ?? "",
    description: product?.description ?? "",
    brand_id: product?.brand_id ?? null,
    base_price: product?.base_price ?? "",
    discounted_price: product?.discounted_price ?? null,
    is_featured: product?.is_featured ?? false,
    status: product?.status ?? "draft",
    category_ids: data.product_categories
      .filter((p) => p.product_id === product?.id)
      .map((p) => p.category_id),
    colours: data.colours
      .filter((c) => c.product_id === product?.id)
      .map((c) => ({
        id: c.id,
        name: c.name,
        hex_code: c.hex_code ?? "",
        sort_order: c.sort_order,
      })),
    variants: data.variants
      .filter((v) => v.product_id === product?.id)
      .map((v) => ({
        id: v.id,
        colour_id: v.colour_id,
        size_id: v.size_id,
        sku: v.sku,
        stock_on_hand: v.stock_on_hand,
        expected_stock: v.stock_on_hand,
        is_active: v.is_active,
      })),
  }));
  const selectedSizes = [...new Set(form.variants.map((v) => v.size_id))];
  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  function addColour() {
    const colour = {
      id: crypto.randomUUID(),
      name: "",
      hex_code: "#282c28",
      sort_order: form.colours.length,
    };
    setForm((f) => ({
      ...f,
      colours: [...f.colours, colour],
      variants: [...f.variants, ...selectedSizes.map((size) => makeVariant(colour.id, size))],
    }));
  }
  function toggleSize(id: string) {
    set(
      "variants",
      selectedSizes.includes(id)
        ? form.variants.filter((v) => v.size_id !== id)
        : [...form.variants, ...form.colours.map((c) => makeVariant(c.id, id))],
    );
  }
  const payload = () => ({
    ...form,
    base_price: normalizePrice(form.base_price),
    discounted_price: form.discounted_price ? normalizePrice(form.discounted_price) : null,
  });
  function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    start(async () => {
      try {
        const result = await saveProduct(payload());
        if (!result.ok) {
          setMessage(result.error.message);
          return;
        }
        router.push(`/admin/products/${result.data.id}?saved=1`);
        router.refresh();
      } catch {
        setMessage("The save could not complete. Check your connection and administrator access.");
      }
    });
  }
  const percentage = form.discounted_price
    ? discountPercentage(normalizePrice(form.base_price), normalizePrice(form.discounted_price))
    : "0";
  return (
    <>
      <form onSubmit={submit} className="space-y-6">
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-6">
            <section className="admin-card space-y-5">
              <div>
                <h2 className="text-lg font-semibold">Product details</h2>
                <p className="mt-1 text-sm text-stone-400">The essentials, in your own words.</p>
              </div>
              <Field label="Product name">
                <input
                  name="name"
                  required
                  maxLength={200}
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((f) => ({
                      ...f,
                      name,
                      slug:
                        !product && (f.slug === slugify(f.name) || !f.slug)
                          ? slugify(name)
                          : f.slug,
                    }));
                  }}
                  placeholder="e.g. Classic cotton polo"
                />
              </Field>
              <Field
                label="URL slug"
                hint="A unique, readable identifier using lowercase letters and hyphens."
              >
                <input
                  name="slug"
                  required
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={form.slug}
                  onChange={(e) => set("slug", e.target.value)}
                />
              </Field>
              <Field
                label="Description"
                hint="Write this description manually. Include material, fit and care information that you know is accurate."
              >
                <textarea
                  name="description"
                  rows={7}
                  maxLength={20000}
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="Describe the product…"
                />
              </Field>
            </section>
            <section className="admin-card space-y-5">
              <h2 className="text-lg font-semibold">Pricing</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Regular price (LKR)">
                  <input
                    name="base_price"
                    inputMode="decimal"
                    required
                    value={form.base_price}
                    onChange={(e) => set("base_price", e.target.value)}
                    onBlur={() => set("base_price", normalizePrice(form.base_price))}
                    placeholder="0.00"
                  />
                </Field>
                <Field label="Sale price (LKR) · optional">
                  <input
                    name="discounted_price"
                    inputMode="decimal"
                    value={form.discounted_price ?? ""}
                    onChange={(e) => set("discounted_price", e.target.value || null)}
                    onBlur={() =>
                      form.discounted_price &&
                      set("discounted_price", normalizePrice(form.discounted_price))
                    }
                    placeholder="0.00"
                  />
                </Field>
              </div>
              {percentage !== "0" && (
                <p className="text-sm text-emerald-800">{percentage}% below the regular price</p>
              )}
            </section>
            <section className="admin-card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Colours & sizes</h2>
                  <p className="mt-1 text-sm text-stone-400">
                    Each combination has its own stock and SKU.
                  </p>
                </div>
                <button
                  type="button"
                  className="admin-button admin-secondary"
                  onClick={addColour}
                  disabled={form.colours.length >= 30}
                >
                  + Add colour
                </button>
              </div>
              {!form.colours.length && (
                <p className="rounded-lg bg-stone-50 p-4 text-sm text-stone-500">
                  Add a colour first, then choose sizes below.
                </p>
              )}
              {form.colours.map((c, index) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-end gap-3 rounded-lg border border-stone-200 p-4"
                >
                  <label className="min-w-40 flex-1 space-y-2">
                    <span className="block text-xs text-stone-500">Colour name</span>
                    <input
                      required
                      aria-label={`Colour ${index + 1} name`}
                      value={c.name}
                      maxLength={80}
                      onChange={(e) =>
                        set(
                          "colours",
                          form.colours.map((x) =>
                            x.id === c.id ? { ...x, name: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="space-y-2">
                    <span className="block text-xs text-stone-500">Swatch</span>
                    <input
                      type="color"
                      aria-label={`Colour ${index + 1} swatch`}
                      className="h-10 w-12 cursor-pointer rounded border border-stone-200"
                      value={c.hex_code || "#282c28"}
                      onChange={(e) =>
                        set(
                          "colours",
                          form.colours.map((x) =>
                            x.id === c.id ? { ...x, hex_code: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="px-2 py-3 text-sm text-red-800 underline"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remove this colour and its variants? Referenced variants or variants with stock must be retained.",
                        )
                      )
                        setForm((f) => ({
                          ...f,
                          colours: f.colours.filter((x) => x.id !== c.id),
                          variants: f.variants.filter((v) => v.colour_id !== c.id),
                        }));
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <div className="border-t border-stone-100 pt-5">
                <div className="mb-3 flex justify-between">
                  <p className="text-sm font-medium">Available sizes</p>
                  <Link href="/admin/sizes" className="text-xs underline">
                    Manage sizes
                  </Link>
                </div>
                {data.sizes.length ? (
                  <div className="flex flex-wrap gap-3">
                    {data.sizes.map((s) => (
                      <label
                        key={s.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 px-3 py-2"
                      >
                        <input
                          type="checkbox"
                          disabled={!form.colours.length}
                          checked={selectedSizes.includes(s.id)}
                          onChange={() => toggleSize(s.id)}
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-stone-500">
                    Create sizes in{" "}
                    <Link href="/admin/sizes" className="underline">
                      Manage sizes
                    </Link>{" "}
                    before adding variants.
                  </p>
                )}
              </div>
              {form.variants.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Colour / size</th>
                        <th>SKU</th>
                        <th>Stock on hand</th>
                        <th>Active</th>
                      </tr>
                    </thead>
                    <tbody>
                      {form.variants.map((v) => (
                        <tr key={v.id}>
                          <td className="min-w-32">
                            {form.colours.find((c) => c.id === v.colour_id)?.name || "Unnamed"} /{" "}
                            {data.sizes.find((s) => s.id === v.size_id)?.name}
                          </td>
                          <td className="min-w-48">
                            <input
                              aria-label={`SKU ${v.sku}`}
                              value={v.sku}
                              maxLength={100}
                              required
                              onChange={(e) =>
                                set(
                                  "variants",
                                  form.variants.map((x) =>
                                    x.id === v.id ? { ...x, sku: e.target.value } : x,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td className="min-w-28">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              required
                              aria-label={`Stock ${form.colours.find((c) => c.id === v.colour_id)?.name} ${data.sizes.find((s) => s.id === v.size_id)?.name}`}
                              value={v.stock_on_hand}
                              onChange={(e) =>
                                set(
                                  "variants",
                                  form.variants.map((x) =>
                                    x.id === v.id
                                      ? { ...x, stock_on_hand: Number(e.target.value) }
                                      : x,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Active ${v.sku}`}
                              checked={v.is_active}
                              onChange={(e) =>
                                set(
                                  "variants",
                                  form.variants.map((x) =>
                                    x.id === v.id ? { ...x, is_active: e.target.checked } : x,
                                  ),
                                )
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs leading-5 text-stone-400">
                Stock includes reserved units. Reductions below live reservations are rejected.
                Referenced variants cannot be removed; zero-stock variants are supported.
              </p>
            </section>
          </div>
          <aside className="space-y-6">
            <section className="admin-card space-y-5">
              <h2 className="font-semibold">Organisation</h2>
              <Field label="Brand">
                <select
                  name="brand_id"
                  value={form.brand_id ?? ""}
                  onChange={(e) => set("brand_id", e.target.value || null)}
                >
                  <option value="">No brand</option>
                  {data.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.is_active ? "" : " (inactive)"}
                    </option>
                  ))}
                </select>
              </Field>
              <div>
                <p className="mb-3 text-sm font-medium">Categories</p>
                <div className="max-h-60 space-y-3 overflow-y-auto">
                  {data.categories.length ? (
                    data.categories.map((c) => (
                      <label key={c.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={form.category_ids.includes(c.id)}
                          onChange={(e) =>
                            set(
                              "category_ids",
                              e.target.checked
                                ? [...form.category_ids, c.id]
                                : form.category_ids.filter((id) => id !== c.id),
                            )
                          }
                        />
                        {c.parent_id ? "— " : ""}
                        {c.name}
                      </label>
                    ))
                  ) : (
                    <p className="text-sm text-stone-400">No categories yet.</p>
                  )}
                </div>
              </div>
              <Link className="text-xs underline" href="/admin/categories">
                Manage categories
              </Link>
            </section>
            <section className="admin-card space-y-5">
              <h2 className="font-semibold">Visibility</h2>
              <Field label="Product status">
                <select
                  name="status"
                  value={form.status}
                  onChange={(e) => set("status", e.target.value as ProductInput["status"])}
                >
                  <option value="draft">Draft</option>
                  <option value="active" disabled={!product}>
                    Published
                  </option>
                  <option value="archived">Archived</option>
                </select>
              </Field>
              <p className="text-xs leading-5 text-stone-400">
                Publishing requires an image and an active variant. Save a new product as a draft to
                add its gallery.
              </p>
              <label className="flex items-center gap-2">
                <input
                  name="is_featured"
                  type="checkbox"
                  checked={form.is_featured}
                  onChange={(e) => set("is_featured", e.target.checked)}
                />
                Featured product
              </label>
            </section>
            {product && (
              <section className="admin-card">
                <h2 className="mb-2 text-sm font-medium">Remove from the catalogue</h2>
                <p className="mb-4 text-xs leading-5 text-stone-400">
                  Unused products with zero stock are deleted. Products with stock or references are
                  archived to preserve history.
                </p>
                <button
                  type="button"
                  disabled={pending}
                  className="text-sm text-red-800 underline"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Delete this product, or archive it if it has stock or references?",
                      )
                    )
                      start(async () => {
                        const result = await deleteProduct(product.id, product.revision);
                        if (!result.ok) setMessage(result.error.message);
                        else {
                          router.push(`/admin/products?notice=${result.data.outcome}`);
                          router.refresh();
                        }
                      });
                  }}
                >
                  Delete product safely
                </button>
              </section>
            )}
          </aside>
        </div>
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white/95 p-4 shadow-lg backdrop-blur">
          <p
            role="status"
            className={`max-w-xl text-sm ${message ? "text-red-800" : "text-stone-400"}`}
          >
            {message || "Changes are saved only when you choose Save product."}
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              className="admin-button admin-secondary"
              onClick={() => {
                const parsed = productInputSchema.safeParse(payload());
                if (!parsed.success)
                  setMessage(parsed.error.issues[0]?.message ?? "Check the product fields.");
                else {
                  setMessage("");
                  setPreview(true);
                }
              }}
            >
              Preview
            </button>
            <button disabled={pending} className="admin-button">
              {pending ? "Saving…" : "Save product"}
            </button>
          </div>
        </div>
      </form>
      {preview && (
        <dialog
          ref={previewDialog}
          onCancel={() => setPreview(false)}
          aria-labelledby="preview-title"
          className="fixed inset-0 z-50 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-black/40 p-5"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-xl bg-white p-8">
            <div className="flex justify-between gap-5">
              <p className="text-xs uppercase tracking-widest text-stone-400">
                Unsaved product preview
              </p>
              <button autoFocus className="text-sm underline" onClick={() => setPreview(false)}>
                Close preview
              </button>
            </div>
            <h2 id="preview-title" className="mb-3 mt-6 text-3xl font-semibold">
              {form.name}
            </h2>
            <p className="text-lg">
              {formatLkr(normalizePrice(form.discounted_price || form.base_price))}
              {form.discounted_price && (
                <span className="ml-3 text-sm text-stone-400 line-through">
                  {formatLkr(normalizePrice(form.base_price))}
                </span>
              )}
            </p>
            <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-stone-500">
              {form.description || "No description entered."}
            </p>
            <p className="mt-5 text-sm">
              {form.colours.map((c) => c.name).join(" · ") || "No colours"}
            </p>
            <p className="mt-2 text-sm text-stone-500">
              {form.variants.length} colour-size variants ·{" "}
              {form.variants.reduce((sum, v) => sum + v.stock_on_hand, 0)} units on hand
            </p>
          </div>
        </dialog>
      )}
    </>
  );
}
