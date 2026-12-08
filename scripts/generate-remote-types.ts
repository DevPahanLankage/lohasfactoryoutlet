import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";

const ref = process.argv[2];
if (!ref || !/^[a-z]{20}$/.test(ref) || (await readFile("supabase/.temp/project-ref", "utf8")).trim() !== ref) throw new Error("Supply the linked project's expected reference.");
const cli = process.platform === "win32" ? "node_modules/@supabase/cli-windows-x64/bin/supabase.exe" : "node_modules/.bin/supabase";
const generated = spawnSync(cli, ["gen", "types", "typescript", `--remote=${ref}`, "--schema", "public"], { encoding: "utf8", timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
if (generated.status !== 0 || !generated.stdout.includes("export type Database =")) throw new Error("Remote type generation failed; existing types preserved.");
const candidate = "supabase/.temp/database.remote.ts";
await writeFile(candidate, generated.stdout);
const check = spawnSync(process.execPath, ["--import=tsx", "scripts/generate-foundation-types.ts", "--check", "--against", candidate], { encoding: "utf8", timeout: 60000 });
if (check.status !== 0) {
  console.error(check.stdout, check.stderr);
  throw new Error("Remote generated types disagree with migrations; existing types preserved.");
}
await writeFile("src/types/database.ts", generated.stdout);
console.log("Saved official remote types after checking table shapes, relationships, enums and RPC signatures against migrations.");
