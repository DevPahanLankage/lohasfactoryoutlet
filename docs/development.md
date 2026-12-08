# Development, configuration and deployment

## Environment variables

Copy `.env.example` to ignored `.env.local`. Empty values are intentional; obtain
real values from the selected Supabase project. Do not place secrets in source,
screenshots, command-line arguments, browser state or checked-in deployment config.

| Variable | Visibility | Required when |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser + server | Using Auth or database services |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser + server | Same; use the project's publishable key, never its secret/service key |
| `APP_URL` | Server | Auth callbacks, product enquiry links and admin upload origin checks; canonical origin, HTTPS in production except loopback |
| `SUPABASE_SECRET_KEY` | Server only | Storefront public projections/private media and guarded admin operations; accepts modern secret or legacy service-role key |
| `PAYMENT_PROVIDER` | Server, reserved | Future provider selection; unused now |
| `PAYMENT_API_KEY` | Server secret, reserved | Future adapter; unused now |
| `PAYMENT_WEBHOOK_SECRET` | Server secret, reserved | Future verified webhook; unused now |

`NODE_ENV` is set by Next.js. Vercel provides `PORT`; no fixed deployment port is
configured. Public variables are embedded at build time, so rebuild after changing
them. Set build and runtime values consistently. The dynamic storefront builds
without contacting Supabase, but needs configured server access at runtime.
Missing config displays recovery/contact states and guards fail closed; this is
not evidence of a working connected backend.

## Local development

Use Node 24 LTS (`.nvmrc`) and npm 11, then `npm ci`. Versions and transitive
dependencies are pinned by `package.json` and `package-lock.json`. `npm run dev`
starts Next.js. `npm run build` and `npm start` run production mode. Tailwind v4
uses the PostCSS plugin and `@theme` in `src/app/globals.css`.

For a complete Supabase stack install/start Docker Desktop (or supported Podman),
then run the pinned CLI through npm. These are CLI v3 commands, verified with
`--help`; local is the default target. `.env.local` is for Next.js and is not a
replacement for CLI shell authentication.

```powershell
npm run db -- start
npm run db -- status
```

Read your own local project's URL/publishable key from the CLI/Studio and populate
`.env.local`. Do not paste status output into shared logs. The local Auth site URL
is `http://localhost:3000`; its callback allowlist contains
`http://localhost:3000/auth/callback`. The generated config uses PostgreSQL 17.
Keep this aligned with the hosted project's major version. Local signup is off,
password minimum is 12 and email confirmations are on. Use Studio to create test
users. Do not switch production settings just to simplify local tests.

## Migrations and types

This repository uses imperative versioned migrations, not declarative schema files.
Do not edit a migration after it has been applied to a shared/hosted database.
Create a new migration using the pinned CLI:

```powershell
npm run db -- migration new descriptive_change
```

Develop changes against a disposable local database. Check advisors and grants,
then generate/review the final migration before sharing it. Never use a reset on
production. On a disposable local stack only, the following drops/recreates local
data and verifies a clean migration history:

```powershell
npm run db -- db reset
npm run db -- migration list
npm run db -- db lint --schema public,private --fail-on error
npm run db -- db advisors --type all --fail-on error
```

The checked-in public types now come from the actual remote Supabase project.
Generate them through the guarded command, which checks the linked reference and
compares the candidate with the migrations before replacing the file:

```powershell
npm run db:types:remote -- jaeyyqkkddzunxxtxwkb
```

`npm run db:types:foundation -- --check` is the offline CI check. It applies the
exact migrations to embedded PostgreSQL and compares rows, inserts, updates, FK
relationships, enums and RPC signatures using TypeScript. It accepts official CLI
formatting and normalizes the equivalent zero-argument RPC representations. It
does not require cloud credentials, compare only text, or silently regenerate
the checked-in types. To bootstrap an entirely offline environment, the same
command without `--check` can still write migration-derived types. Private schemas
are deliberately excluded from browser-facing types.

For a real local Supabase stack, the official generator is also available:

```powershell
npm exec -- supabase gen types typescript --schema public | Set-Content -Encoding utf8 src/types/database.ts
```

Use `npm exec` here to avoid npm's script preamble being written into TypeScript.
Never hand-edit generated row types. The bootstrap RPC mapping deliberately fails
if the application's public function set changes without a type update.

## Hosted Supabase setup

1. Create a development project and a separate production project. Save credentials
   in the appropriate local/deployment secret stores. Keep `private` out of the
   exposed schemas. Disable automatic public table exposure if available; existing
   migrations include explicit grants either way.
2. Use a scoped CLI access token with the minimum permissions shown in each
   command's `--help`. Run `npm run db -- login --help` and
   `npm run db -- link --help` before logging in/linking the intended project.
3. Review the migration target and diff. CLI v3 needs explicit `--remote` for a
   linked hosted project. First inspect the dry run:

   ```powershell
   npm run db -- db push --remote --dry-run
   npm run db -- db push --remote
   npm run db -- migration list --remote
   npm run db -- db lint --remote --schema public,private --fail-on error
   npm run db -- db advisors --remote --type all --fail-on error
   ```

   The real push asks for confirmation in the CLI. In a reviewed release pipeline,
   `--yes` is the CLI's explicit noninteractive confirmation. This agent has not
   connected or pushed any hosted project.
4. Verify all application RLS and grants, both private Storage buckets and migration
   history. Run HTTP/API integration tests with two customer accounts and a guest.
5. Create/invite the real administrator in Auth; obtain its UUID and run the
   commented insert from `supabase/bootstrap-admin.sql` as a trusted SQL owner.
   Verify sign in, `/admin` access, and a second ordinary user's rejection. Do not
   add a universal admin signup flow or seed credentials.
6. Set hosted Auth canonical site URL and the exact deployed `/auth/callback` URL.
   Configure SMTP, email templates, rate limits, password policy and signup policy.
   No OAuth provider or email-link initiation flow is enabled in this phase.

## Vercel deployment

Import the repository into Vercel as a **Next.js** project with Node.js 24. Use
`npm ci` and `npm run build`; leave Next.js output conventions unchanged. Configure
the public Supabase URL/key before building and the canonical HTTPS `APP_URL` for
that environment. Leave gateway secrets blank until a provider is selected. The
server secret is required by the storefront and guarded admin services. Keep it
server-only in the corresponding deployment environment. No `vercel.json` is necessary.

Apply/review database migrations in a release step before deploying code that
depends on them. Vercel build must not mutate the database. Use separate Supabase
projects for previews/development, never automatically reset production, and avoid
wildcard production auth redirects. Test `/`, `/login`, anonymous `/account` and
`/admin`, then real login, refresh, sign out and role revocation. Enable indexing
only when the real store launches; root metadata currently disables it.

Confirm backup/restore and rollback procedures before commerce launch. Roll back
application deployments through Vercel; use a reviewed forward database migration
for schema repair. Historical snapshot triggers deliberately prevent routine
destructive order edits. No remote deployment was performed in Phase 1.

## Checks and constraints in this environment

Phase 2D adds `npm run store:validate -- <project-ref> [http://127.0.0.1:3100]`.
It validates the installed management functions in a rollback and checks public
API permissions. See [store operations](store-management.md) and the
[current report](phase-2d-report.md) for verified scope, migrations and remaining
admin/email/HTTPS checks. The remote manifest includes column-level grants.

`npm run check` runs lint/typecheck/tests/build. `npm audit` checks installed
dependencies. PGlite executes application migrations and SQL-role tests without
Docker. Phase 1.5 additionally verified the actual linked Supabase project,
including PostgreSQL metadata, Auth, Data API ownership and private Storage.
Docker and `psql` are still unnecessary for the provided cloud validation tools.

```powershell
npm run env:audit -- --build
npm run supabase:inspect -- jaeyyqkkddzunxxtxwkb
npm run supabase:verify-schema -- jaeyyqkkddzunxxtxwkb
```

Those commands are read-only. The environment audit verifies `.gitignore` in an
isolated temporary Git repository and scans project/client files for the actual
configured secret values without printing them. It cannot inspect commit history
when the workspace is not a Git repository.

The opt-in integration validator creates **temporary customer Auth users and
Storage objects**, exercises the actual app's auth actions, and runs application
fixtures in a rolled-back SQL transaction. It never creates an administrator or
disables retention triggers. Its sequence allocation tests leave normal number
gaps. Run it only against the explicitly intended project:

```powershell
# Start the already-built app in one terminal. Do not rebuild during validation.
npm start -- --hostname 127.0.0.1 --port 3100
# In another terminal:
npm run supabase:validate -- jaeyyqkkddzunxxtxwkb http://127.0.0.1:3100
```

It removes its own fixtures in `finally`. A crash/forced termination can interrupt
cleanup: `supabase/.temp/validation-users.json` retains only the created Auth UUIDs
and run marker for recovery, never passwords/tokens. Confirm the run marker before
removing such users, and inspect only the corresponding Storage prefix. Do not run
the mutating validator automatically in CI against production. Phase 2C adds independent stock-race tests using newly generated, unexposed schema
copies and verified cleanup: `npm run test:concurrency -- <project-ref>`. See
[commerce operations](commerce.md) for isolation and production HTTP commands.
See [the Phase 1.5 report](phase-1.5-report.md) for exact verified scope and remaining
dashboard/admin setup. The local configuration is not automatically pushed.
