import test from "node:test";
import assert from "node:assert/strict";
import { moneySchema, moneyToMinorUnits, formatLkr } from "../src/lib/money";
import { safeAuthDestination, signInSchema } from "../src/lib/validation/auth";

test("money validation preserves precision and rejects unsafe representations", () => {
  for (const value of ["NaN", "Infinity", "-1.00", "1e3", "1.001", "10000000000.00", "01.00"]) {
    assert.equal(moneySchema.safeParse(value).success, false, value);
  }
  assert.equal(moneyToMinorUnits("9999999999.99"), 999999999999n);
  assert.equal(moneyToMinorUnits("0.10") + moneyToMinorUnits("0.20"), 30n);
  assert.equal(formatLkr("1234.50"), "LKR 1,234.50");
});

test("auth boundaries reject invalid forms and external redirect targets", () => {
  assert.equal(signInSchema.safeParse({ email: "invalid", password: "" }).success, false);
  assert.equal(signInSchema.safeParse({ email: "test@example.test", password: "secret" }).success, true);
  for (const value of ["https://example.test", "//example.test", "/\\example.test", "/admin?next=bad", null]) {
    assert.equal(safeAuthDestination(value), "/account");
  }
  assert.equal(safeAuthDestination("/admin"), "/admin");
});
