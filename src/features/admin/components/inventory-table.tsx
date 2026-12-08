"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateStock, setLowStockThreshold } from "../server/actions";
import type { InventoryRow } from "../contracts";
import { StatusBadge } from "./primitives";
export function ThresholdForm({ threshold }: { threshold: number }) {
  const router = useRouter(),
    [value, setValue] = useState(threshold),
    [pending, start] = useTransition(),
    [message, setMessage] = useState("");
  return (
    <form
      className="admin-card mb-6 flex flex-wrap items-end gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await setLowStockThreshold(value);
          setMessage(result.ok ? "Threshold saved." : result.error.message);
          router.refresh();
        });
      }}
    >
      <label className="w-36 space-y-2">
        <span className="block font-medium">Low-stock threshold</span>
        <input
          type="number"
          min={0}
          max={10000}
          required
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
        />
      </label>
      <button className="admin-button admin-secondary" disabled={pending}>
        {pending ? "Saving…" : "Update threshold"}
      </button>
      <p className="max-w-lg pb-2 text-xs leading-5 text-stone-400">
        Low stock means available units at or below this value. Reserved units are excluded. Initial
        configurable default: 5.
      </p>
      <p role="status" className="w-full text-sm text-stone-500">
        {message}
      </p>
    </form>
  );
}
export function InventoryTable({ rows, threshold }: { rows: InventoryRow[]; threshold: number }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Product / variant</th>
            <th>Brand</th>
            <th>On hand</th>
            <th>Reserved</th>
            <th>Available</th>
            <th>Status</th>
            <th>Adjust stock</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.variant_id}:${row.updated_at}`}>
              <td className="min-w-52">
                <Link
                  className="font-medium hover:underline"
                  href={`/admin/products/${row.product_id}`}
                >
                  {row.product_name}
                </Link>
                <p className="mt-1 text-xs text-stone-400">
                  {row.colour} / {row.size} · {row.sku}
                  {!row.is_active || row.product_status !== "active" ? " · Not published" : ""}
                </p>
              </td>
              <td className="text-stone-500">{row.brand ?? "—"}</td>
              <td>{row.on_hand}</td>
              <td className="text-stone-500">{row.reserved}</td>
              <td className="font-semibold">{row.available}</td>
              <td>
                <StatusBadge
                  status={
                    row.available <= 0
                      ? "Out of stock"
                      : row.available <= threshold
                        ? "Low stock"
                        : "Available"
                  }
                />
              </td>
              <td>
                <StockEditor row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function StockEditor({ row }: { row: InventoryRow }) {
  const router = useRouter(),
    [quantity, setQuantity] = useState(row.on_hand),
    [pending, start] = useTransition(),
    [message, setMessage] = useState("");
  return (
    <form
      className="min-w-44"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await updateStock({ id: row.variant_id, quantity, stamp: row.updated_at });
          setMessage(result.ok ? "Saved." : result.error.message);
          router.refresh();
        });
      }}
    >
      <div className="flex items-center gap-2">
        <input
          aria-label={`Stock for ${row.product_name} ${row.colour} ${row.size}`}
          type="number"
          min={0}
          step={1}
          required
          value={quantity}
          onChange={(e) => setQuantity(Number(e.target.value))}
        />
        <button className="admin-button admin-secondary" disabled={pending}>
          Save
        </button>
      </div>
      <p role="status" className="mt-1 max-w-56 text-xs text-red-800">
        {message}
      </p>
    </form>
  );
}
