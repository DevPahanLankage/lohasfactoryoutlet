import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";

/** Supabase-owned schemas are minimal test doubles; application SQL is unmodified. */
export const supabaseTestBootstrap = `
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    create schema storage;
    create table storage.buckets (
      id text primary key, name text not null, public boolean not null default false,
      file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text not null
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant all on storage.objects to anon, authenticated, service_role;
  `;
export async function createTestDatabase(through?: string) {
  const db = new PGlite();
  await db.exec(supabaseTestBootstrap);
  const migrations = (await readdir("supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  if (through && !migrations.includes(through)) {
    await db.close();
    throw new Error("Unknown migration boundary.");
  }
  for (const migration of migrations) {
    if (through && migration > through) break;
    await db.exec(await readFile(`supabase/migrations/${migration}`, "utf8"));
  }
  return db;
}
