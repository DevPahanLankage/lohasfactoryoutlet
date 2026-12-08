import test from "node:test";
import assert from "node:assert/strict";
import { publicSupabaseEnvSchema, supabaseSecretSchema } from "../src/lib/env/schema";

function legacyKey(role: string) {
  return `header.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.signature`;
}

test("public configuration rejects privileged keys and unsafe project origins", () => {
  const url = "https://project.supabase.co";
  for (const key of ["sb_secret_test", legacyKey("service_role"), "not-a-key", ""]) {
    assert.equal(publicSupabaseEnvSchema.safeParse({ url, key }).success, false);
  }
  for (const badUrl of ["http://project.supabase.co", "https://user:password@project.supabase.co", "https://project.supabase.co/rest/v1", "https://project.supabase.co?key=bad"]) {
    assert.equal(publicSupabaseEnvSchema.safeParse({ url: badUrl, key: "sb_publishable_test" }).success, false);
  }
  assert.equal(publicSupabaseEnvSchema.safeParse({ url, key: "sb_publishable_test" }).success, true);
  assert.equal(publicSupabaseEnvSchema.safeParse({ url, key: legacyKey("anon") }).success, true);
  assert.equal(publicSupabaseEnvSchema.safeParse({ url: "http://127.0.0.1:54321", key: "sb_publishable_test" }).success, true);
});

test("server credentials reject public keys without exposing supplied values", () => {
  assert.equal(supabaseSecretSchema.safeParse("sb_publishable_test").success, false);
  assert.equal(supabaseSecretSchema.safeParse(legacyKey("anon")).success, false);
  assert.equal(supabaseSecretSchema.safeParse("sb_secret_test").success, true);
  assert.equal(supabaseSecretSchema.safeParse(legacyKey("service_role")).success, true);
});
