import { z } from "zod";

// At external boundaries, use decimal strings; never calculate totals with JS floats.
export const moneySchema = z
  .string()
  .regex(
    /^(0|[1-9]\d{0,9})\.\d{2}$/,
    "Expected a nonnegative decimal with two fractional digits.",
  );
export type Money = z.infer<typeof moneySchema>;

export function moneyToMinorUnits(value: Money): bigint {
  const [whole, fraction] = moneySchema.parse(value).split(".");
  return BigInt(whole!) * 100n + BigInt(fraction!);
}

export function formatLkr(value: Money) {
  const amount = moneySchema.parse(value);
  const [whole, fraction] = amount.split(".");
  return `LKR ${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
}

export function discountPercentage(regular: string, sale: string): string {
  if (
    !moneySchema.safeParse(regular).success ||
    !moneySchema.safeParse(sale).success
  )
    return "0";
  const base = moneyToMinorUnits(regular),
    price = moneyToMinorUnits(sale);
  if (base <= 0n || price <= 0n || price >= base) return "0";
  const units = ((base - price) * 10000n + base / 2n) / base;
  return `${units / 100n}.${String(units % 100n).padStart(2, "0")}`;
}
