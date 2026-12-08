import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm, realpath } from "node:fs/promises";
import { join, relative, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { z } from "zod";

const [ref, rawId] = process.argv.slice(2),
  id = z.uuid().parse(rawId);
if (
  !ref ||
  !/^[a-z]{20}$/.test(ref) ||
  (await readFile("supabase/.temp/project-ref", "utf8")).trim() !== ref
)
  throw new Error(
    "Supply the linked project reference followed by the explicit Supabase Auth user UUID.",
  );
const directory = await mkdtemp(join(tmpdir(), "lohas-admin-bootstrap-"));
try {
  const file = join(directory, "grant.sql");
  await writeFile(
    file,
    `begin;
    select pg_advisory_xact_lock(hashtextextended('lohas-initial-administrator',0));
    do $$ begin
      if not exists(select 1 from auth.users where id='${id}' and email_confirmed_at is not null) then raise exception 'Create and confirm this user in Supabase Auth before granting membership'; end if;
      if exists(select 1 from private.admin_users where user_id<>'${id}') then raise exception 'Another administrator exists; use a reviewed SQL procedure for any additional administrator'; end if;
      insert into private.admin_users(user_id) values('${id}') on conflict do nothing;
    end $$;
    commit;
    select true as administrator_membership_granted;`,
  );
  const cli =
    process.platform === "win32"
      ? "node_modules/@supabase/cli-windows-x64/bin/supabase.exe"
      : "node_modules/.bin/supabase";
  const result = spawnSync(
    cli,
    ["db", "query", `--remote=${ref}`, "--file", file, "--yes", "--output-format", "json"],
    { encoding: "utf8", timeout: 60000 },
  );
  if (result.status !== 0 || !result.stdout.includes('"administrator_membership_granted": true'))
    throw new Error(
      "Provisioning did not succeed. Confirm the Auth user, project link and existing membership in the SQL editor. No credentials are accepted by this script.",
    );
  console.log(
    "Administrator membership granted to the explicitly selected, confirmed Supabase Auth user. Sign in through /login.",
  );
} finally {
  const parent = await realpath(tmpdir()),
    target = await realpath(directory),
    child = relative(parent, target);
  if (child.startsWith("..") || isAbsolute(child) || !child.startsWith("lohas-admin-bootstrap-"))
    throw new Error("Unsafe temporary cleanup target.");
  await rm(target, { recursive: true });
}
