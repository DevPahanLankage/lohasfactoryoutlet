"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTaxonomy } from "../server/actions";
import { slugify, type TaxonomyInput, type TaxonomyKind } from "../schemas";
import type { TaxonomyRow } from "../contracts";
import { StatusBadge } from "./primitives";
const blank: TaxonomyInput = {
  id: null,
  name: "",
  slug: "",
  parent_id: null,
  is_active: true,
  sort_order: 0,
};
export function TaxonomyManager({ kind, rows }: { kind: TaxonomyKind; rows: TaxonomyRow[] }) {
  const router = useRouter(),
    [form, setForm] = useState<TaxonomyInput>(blank),
    [pending, start] = useTransition(),
    [message, setMessage] = useState("");
  const singular = kind === "categories" ? "category" : kind === "brands" ? "brand" : "size";
  function save(remove = false, value = form) {
    start(async () => {
      try {
        const result = await saveTaxonomy(kind, value, remove);
        if (result.ok) {
          setForm(blank);
          setMessage(remove ? "Record deleted." : "Changes saved.");
          router.refresh();
        } else setMessage(result.error.message);
      } catch {
        setMessage("The change could not complete. Check your administrator access.");
      }
    });
  }
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1fr_340px]">
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        {rows.length ? (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                {kind === "categories" && <th>Parent</th>}
                <th>{kind === "sizes" ? "Order" : "Visibility"}</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <p className="font-medium">{row.name}</p>
                    {row.slug && <p className="mt-1 text-xs text-stone-400">{row.slug}</p>}
                  </td>
                  {kind === "categories" && (
                    <td className="text-stone-500">
                      {rows.find((r) => r.id === row.parent_id)?.name ?? "Top level"}
                    </td>
                  )}
                  <td>
                    {kind === "sizes" ? (
                      row.sort_order
                    ) : (
                      <StatusBadge status={row.is_active ? "active" : "inactive"} />
                    )}
                  </td>
                  <td className="space-x-4 whitespace-nowrap">
                    <button
                      className="underline"
                      onClick={() => {
                        setForm({
                          id: row.id,
                          name: row.name,
                          slug: row.slug ?? "",
                          parent_id: row.parent_id ?? null,
                          is_active: row.is_active ?? true,
                          sort_order: row.sort_order ?? 0,
                        });
                        setMessage("");
                      }}
                    >
                      Edit
                    </button>
                    <button
                      disabled={pending}
                      className="text-red-800 underline"
                      onClick={() => {
                        if (
                          window.confirm(`Delete ${row.name}? Referenced records must be retained.`)
                        )
                          save(true, {
                            id: row.id,
                            name: row.name,
                            slug: row.slug ?? "",
                            parent_id: row.parent_id ?? null,
                            is_active: row.is_active ?? true,
                            sort_order: row.sort_order ?? 0,
                          });
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="px-6 py-16 text-center">
            <h2 className="font-semibold">No {kind} yet</h2>
            <p className="mt-2 text-sm text-stone-400">
              Create your first {singular} using the form.
            </p>
          </div>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="admin-card space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {form.id ? "Edit" : "Add"} {singular}
          </h2>
          {form.id && (
            <button type="button" className="text-xs underline" onClick={() => setForm(blank)}>
              Cancel
            </button>
          )}
        </div>
        <label className="block space-y-2">
          <span className="block font-medium">Name</span>
          <input
            required
            maxLength={kind === "sizes" ? 50 : 150}
            value={form.name}
            onChange={(e) => {
              const name = e.target.value;
              setForm((f) => ({
                ...f,
                name,
                slug: !f.id && (!f.slug || f.slug === slugify(f.name)) ? slugify(name) : f.slug,
              }));
            }}
          />
        </label>
        {kind !== "sizes" && (
          <label className="block space-y-2">
            <span className="block font-medium">Slug</span>
            <input
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
            />
          </label>
        )}
        {kind === "categories" && (
          <label className="block space-y-2">
            <span className="block font-medium">Parent category</span>
            <select
              value={form.parent_id ?? ""}
              onChange={(e) => setForm({ ...form, parent_id: e.target.value || null })}
            >
              <option value="">Top level</option>
              {rows
                .filter((r) => r.id !== form.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {kind === "sizes" ? (
          <label className="block space-y-2">
            <span className="block">Display order</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={1}
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })}
            />
          </label>
        ) : (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            Visible in the catalogue
          </label>
        )}
        <button disabled={pending} className="admin-button w-full">
          {pending ? "Saving…" : form.id ? "Save changes" : `Create ${singular}`}
        </button>
        <p role="status" className="text-sm text-stone-500">
          {message}
        </p>
        <p className="text-xs leading-5 text-stone-400">
          {kind === "sizes"
            ? "Use a named one-size entry for accessories when appropriate. Referenced sizes cannot be deleted."
            : "Deactivate records you want to keep for existing products and history."}
        </p>
      </form>
    </div>
  );
}
