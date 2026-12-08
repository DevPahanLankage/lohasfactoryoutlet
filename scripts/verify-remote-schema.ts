import { isDeepStrictEqual } from "node:util";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createTestDatabase } from "./database-harness";

const ref = process.argv[2];
if (!ref || !/^[a-z]{20}$/.test(ref))
  throw new Error("Supply the expected project reference.");
const linked = (await readFile("supabase/.temp/project-ref", "utf8")).trim();
if (linked !== ref)
  throw new Error("Linked project does not match the expected reference.");
const cli =
  process.platform === "win32"
    ? "node_modules/@supabase/cli-windows-x64/bin/supabase.exe"
    : "node_modules/.bin/supabase";
const remote = spawnSync(
  cli,
  [
    "db",
    "query",
    `--remote=${ref}`,
    "--read-only",
    "--file",
    "supabase/verify-foundation.sql",
    "--output-format",
    "json",
  ],
  { encoding: "utf8", timeout: 60000, maxBuffer: 8 * 1024 * 1024 },
);
if (remote.status !== 0)
  throw new Error(
    "Read-only remote schema inspection failed; no changes made.",
  );
const parsed: unknown = JSON.parse(remote.stdout);
if (
  typeof parsed !== "object" ||
  parsed === null ||
  !("rows" in parsed) ||
  !Array.isArray(parsed.rows)
)
  throw new Error("Unexpected CLI response.");
const row: unknown = parsed.rows[0];
if (typeof row !== "object" || row === null || !("manifest" in row))
  throw new Error("No remote manifest returned.");
const boundaryIndex = process.argv.indexOf("--through");
const through =
  boundaryIndex === -1 ? undefined : process.argv[boundaryIndex + 1];
if (boundaryIndex !== -1 && !through)
  throw new Error("Supply a migration filename after --through.");
const db = await createTestDatabase(through);
try {
  const local = await db.query<{ manifest: unknown }>(
    await readFile("supabase/verify-foundation.sql", "utf8"),
  );
  const expected = local.rows[0]!.manifest;
  const actual = row.manifest;
  if (
    typeof actual !== "object" ||
    actual === null ||
    typeof expected !== "object" ||
    expected === null
  )
    throw new Error("Invalid manifest.");
  const remoteValues = actual as Record<string, unknown>;
  const localValues = expected as Record<string, unknown>;
  const mismatches = Object.keys(localValues).filter(
    (key) => !isDeepStrictEqual(remoteValues[key], localValues[key]),
  );
  if (mismatches.length) {
    const details = mismatches.map((key) => {
      const a = remoteValues[key],
        b = localValues[key];
      return {
        category: key,
        remoteCount: Array.isArray(a) ? a.length : null,
        localCount: Array.isArray(b) ? b.length : null,
        firstDifferentEntry:
          Array.isArray(a) && Array.isArray(b)
            ? a.findIndex(
                (entry: unknown, index: number) =>
                  !isDeepStrictEqual(entry, b[index]),
              )
            : null,
      };
    });
    console.log(
      JSON.stringify(
        { exactSchemaMatch: false, differences: details },
        null,
        2,
      ),
    );
    throw new Error(
      "Remote manifest differs; inspect the named categories before changing any database objects.",
    );
  }
  const counts = Object.fromEntries(
    Object.entries(actual).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.length : 0,
    ]),
  );
  console.log(
    JSON.stringify(
      { projectRef: ref, exactSchemaMatch: true, counts },
      null,
      2,
    ),
  );
} finally {
  await db.close();
}
