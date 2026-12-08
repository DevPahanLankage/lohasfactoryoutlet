import { readFile, readdir, mkdtemp, rm, realpath, stat } from "node:fs/promises";
import { resolve, join, relative, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";
import { publicSupabaseEnvSchema, supabaseSecretSchema } from "../src/lib/env/schema";

const root = process.cwd();
const local = parseEnv(await readFile(".env.local", "utf8"));
const publicResult = publicSupabaseEnvSchema.safeParse({ url: local.NEXT_PUBLIC_SUPABASE_URL, key: local.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY });
const secretResult = supabaseSecretSchema.safeParse(local.SUPABASE_SECRET_KEY);
if (!publicResult.success || !secretResult.success) throw new Error("Environment validation failed; values suppressed.");
const entries = Object.entries(local).filter((entry): entry is [string, string] => typeof entry[1] === "string");
const secretValues = entries.filter(([name, value]) => !name.startsWith("NEXT_PUBLIC_") &&
  /SECRET|TOKEN|PASSWORD|API_KEY/.test(name) && value.length > 0).map(([, value]) => value);
const exposedNames = entries.filter(([name, value]) => name.startsWith("NEXT_PUBLIC_") &&
  (/SECRET|SERVICE_ROLE|PASSWORD/.test(name) || secretValues.some((secret) => value.includes(secret)))).map(([name]) => name);
if (exposedNames.length) throw new Error(`Privileged public environment variable names: ${exposedNames.join(", ")}`);

// Test the real ignore rules without initializing or changing the user's repository.
const temporary = await mkdtemp(join(tmpdir(), "lohas-ignore-audit-"));
let localIgnored = false, exampleIgnored = false;
try {
  const init = spawnSync("git", ["init", "--quiet", temporary], { encoding: "utf8" });
  if (init.status !== 0) throw new Error("Could not initialize isolated ignore-rule audit.");
  const check = (name: string) => spawnSync("git", [`--git-dir=${join(temporary, ".git")}`, `--work-tree=${root}`, "check-ignore", "--no-index", "-q", name], { cwd: root }).status === 0;
  localIgnored = check(".env.local");
  exampleIgnored = check(".env.example");
} finally {
  const parent = await realpath(tmpdir());
  const target = await realpath(temporary);
  const child = relative(parent, target);
  if (child.startsWith("..") || isAbsolute(child) || !child.startsWith("lohas-ignore-audit-")) throw new Error("Refusing unsafe temporary directory cleanup.");
  await rm(target, { recursive: true });
}
if (!localIgnored || exampleIgnored) throw new Error("Environment Git ignore rules are incorrect.");

const findings: string[] = [];
let scannedFiles = 0;
async function scan(directory: string, build: boolean) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", ".git", ".temp", ".branches"].includes(entry.name)) continue;
      if (!build && entry.name === ".next") continue;
      await scan(path, build);
    } else if (entry.isFile()) {
      if (entry.name.startsWith(".env") && entry.name !== ".env.example") continue;
      const bytes = await readFile(path);
      scannedFiles++;
      if (secretValues.some((secret) => bytes.includes(Buffer.from(secret)))) findings.push(relative(root, path));
    }
  }
}
await scan(root, false);
let clientBundleFiles = 0;
if (process.argv.includes("--build")) {
  try { await stat(".next/static"); } catch { throw new Error("Build output is required for --build audit."); }
  const before = scannedFiles;
  await scan(resolve(".next/static"), true);
  clientBundleFiles = scannedFiles - before;
}
const git = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
console.log(JSON.stringify({
  projectRef: new URL(publicResult.data.url).hostname.split(".")[0],
  publicEnvironmentValid: true, serverSecretValid: true, privilegedPublicVariables: exposedNames,
  envLocalIgnored: localIgnored, envExampleIgnored: exampleIgnored,
  gitRepositoryPresent: git.status === 0, committedFileAudit: git.status === 0 ? "working-tree scan only; inspect history separately" : "not applicable: no Git repository",
  scannedFiles, clientBundleFiles, secretOccurrencesOutsideIgnoredEnv: findings
}, null, 2));
if (findings.length) process.exitCode = 1;
