import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createTestDatabase } from "../scripts/database-harness";

test("remote commerce validation script executes real RPC assertions and leaves no fixture rows", async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(await readFile("supabase/validate-commerce.sql", "utf8"));
    const result = await db.query<{ count: number }>(
      "select count(*)::integer as count from public.products where slug like 'phase2c-%'",
    );
    assert.equal(result.rows[0]!.count, 0);
  } finally {
    await db.close();
  }
});
