# Phase 1.5 — Supabase integration and validation

Validated on 20 November 2026 against project **`jaeyyqkkddzunxxtxwkb`**.
The project is connected, the three original migrations are applied, and the
existing application authentication flows have been exercised against real Auth.
This report distinguishes completed integration from the remaining launch checks.

## 1. Connection and preflight

The URL matches the supplied project's HTTPS origin. The configured publishable
key authenticates public Auth/Data API requests, and the server secret authenticates
privileged Auth/Storage operations. The CLI initially had no login or link. After
the user completed CLI authentication, the existing CLI 3.2.0 configuration was
linked to the exact supplied reference. No API key was used as a CLI access token.

Before migration, a read-only PostgreSQL inspection established:

- PostgreSQL 17.12; no application relations or custom enum/domain types in public
  or private; the private schema did not exist.
- No applied application migration history and no Storage buckets/policies.
- A pre-existing Supabase `public.rls_auto_enable()` event-trigger helper and the
  platform event triggers. These were inspected and preserved.
- No object names conflicted with the existing migrations. The dry run selected
  precisely the three intended files, with no seeds or custom roles.

An early explicit-ref migration-history attempt hit an IPv6 limitation before
linking. Once linked, the CLI used its configured pooler/login-role connection and
history/push/lint succeeded. No database password or connection URL was committed.

## 2. Migration status

Applied using `db push --remote --skip-vault --yes`, in the original order:

1. `20261120083701_foundation.sql`
2. `20261120083702_security_and_storage.sql`
3. `20261120083704_stock_reservations.sql`

All local/remote version entries match. A subsequent dry run reports the remote
database up to date with no pending migrations. No second migration set was created.
No existing migration file was changed, and no reset, drop, truncation, seed,
unrelated-object replacement or Vault/config push was run.

## 3. Actual remote objects verified

`supabase:verify-schema` compares the remote catalogue to an independently migrated
embedded PostgreSQL database, including definitions and effective role privileges:

| Object category | Verified count |
| --- | ---: |
| Tables | 31: 29 public, 2 private |
| Columns, defaults and nullability | 246 |
| PK/FK/unique/check constraints | 166 |
| Indexes | 88 |
| RLS policies, including catalogue Storage policies | 101 |
| Application triggers | 30 |
| Application functions and execute permissions | 11 |
| Enum types | 4 |
| Fixed-precision money domain | 1 |
| Private order/invoice sequences | 2 |
| Table-role privilege combinations | 93 |
| Private Storage buckets | 2 |

The comparison is exact within these categories; it excludes unrelated platform
functions. PostgreSQL 18's separate NOT NULL constraint catalogue entries are
normalized when comparing the embedded engine to remote PostgreSQL 17; nullability
is still checked for every column. No constraint or policy is skipped to pass.

Actual table relationships are documented in [database.md](database.md). All
application tables have RLS enabled; `private` is not exposed through the Data API.
The official CLI generated the checked-in public database types from this project.
A semantic offline check verifies table shapes, relationships, enums and all four
application RPC signatures against the migrations. A deliberately altered field
type was also rejected, confirming that the checker detects drift.

## 4. RLS, ownership and private Storage

Verified against real services/PostgreSQL:

- Public catalogue/config endpoints respond while anonymous reads of orders,
  customer data, inventory, payments, carts and reservations are denied.
- Two temporary authenticated customers can insert their own profiles. A customer
  cannot see the other profile or reassign ownership through the Data API.
- Rolled-back SQL fixtures additionally verify order/child ownership, address
  reassignment prevention, denial of customer payment writes and guest-hash reads,
  anonymous private-schema denial and service-only stock RPC execution.
- Both `catalogue` and `invoices` are private with matching MIME/size restrictions.
  Temporary uploads were downloadable through server-signed URLs; anonymous and
  ordinary-customer direct downloads and customer URL signing were denied.
- All temporary files and customer accounts were removed. No administrator was
  created, so positive admin upload and live admin membership revocation were not
  exercised against the actual project; those paths remain covered only offline.

## 5. Authentication results

Verified real password sign-in, `getUser()` identity verification, refresh-token
rotation, sign-out, and rejection of a signed-out refresh token. Editing the test
user's metadata to claim administrator status did not confer admin access.

The existing app was run from its production build on isolated local port 3100.
HTTP tests submitted the actual rendered Next server-action forms and verified:

- Anonymous account/admin requests redirect to login.
- Sign-in returns the expected redirect, writes SSR cookies and opens the account
  route with the correct authenticated identity.
- Ordinary customers receive 404 at the protected admin route.
- Changing only the local cookie's expiry metadata causes the existing proxy to
  refresh through real Auth, forward rotated cookies and retain account access.
- Authenticated/refresh responses are private and uncacheable.
- The existing sign-out action clears cookies and account access is protected again.

These tests used an HTTP cookie jar, not a browser automation engine. Deployed HTTPS,
browser cookie policy, real email delivery and the PKCE callback round trip were
not exercised. No administrator exists; positive administrator login remains a
manual check after the owner provisions the intended account.

Read-only hosted configuration comparison established that email sign-in is on,
email confirmation is required, public signup is enabled, minimum password length
is 6, and additional redirect URLs are empty. The local config specifies signup
off, minimum length 12 and the localhost callback. Remote schemas include `public`
and `graphql_public`, with no `private`. Remote settings were not changed.

## 6. Stock, numbering and financial integrity

A real PostgreSQL transaction created isolated catalogue/cart/order fixtures and
then rolled everything back. Assertions verified:

- Reservation retries return the same live hold.
- Competing cart quantities exceeding remaining stock are rejected.
- Inventory cannot be reduced below active reservations.
- Release is repeatable and permits subsequent reservations.
- Consumption decrements once, converts the cart and remains idempotent.
- An expired hold cannot be consumed.
- Distinct generated order numbers have the intended format.
- Catalogue price changes do not alter historical prices; item/order/invoice
  snapshot mutations and NaN amounts are rejected.
- Order-status changes preserve separate payment state and append history.

Two overlapping independent PostgreSQL backends also allocated distinct values
from the order sequence. **Shared-variant concurrent checkout/overselling races
were not tested.** Such a test requires committed inventory fixtures visible to
both connections; the deliberate inventory/order retention triggers prevent safe
ordinary deletion of those fixtures. No triggers were disabled and no production
rows were used. Plan that test in a dedicated disposable environment before checkout.

PostgreSQL sequences are nontransactional, so the numbering checks leave normal
sequence gaps. Application fixtures were rolled back; final read-only cleanup
checks found no validation users, files, products or orders. Store contact settings
are the original migration's verified business information, not test data.

## 7. Environment and implementation findings

`.env.local` remains unchanged and ignored by the existing rules; `.env.example`
retains placeholders. The rules were tested using an isolated temporary Git
repository without initializing this workspace. This workspace is not a Git
repository, so there is no commit history to inspect.

No configured privileged secret was found in scanned project files or emitted
client bundles. Only public URL/key variables are exposed to browser code; the
privileged factory still imports `server-only`. Credential values, test passwords,
session tokens and signed URLs were never printed. Temporary test credentials
exist only in process memory. The recovery journal contains UUIDs/run markers only.

The existing clients, proxy and auth flows were retained. Environment validation
was tightened to reject a privileged key in the public-key slot, a public key in
the secret slot, insecure remote origins and URLs containing credentials/paths.
Legacy anon/service-role key compatibility remains explicit. Error text is generic.

Added read-only inspection/audit/schema-manifest tools, an opt-in fixture-cleaning
integration validator and SQL assertion files, guarded official remote type
generation, semantic type checks and environment regression tests. Updated the
operating/security documentation. No storefront, admin editor, checkout or payment
feature was added. No new runtime or development dependency was required.

## 8. Commands and outcomes

| Command/check | Outcome |
| --- | --- |
| CLI `--version`, relevant `--help` inspection | Existing CLI 3.2.0 confirmed; current command/flag semantics checked |
| CLI `whoami` | Initially required login; succeeded after user authentication |
| `db link jaeyyqkkddzunxxtxwkb` | Linked to exact intended project |
| `db query --remote --read-only --file supabase/inspect-remote.sql` | Preflight inspected schemas, functions, policies, types, buckets and history existence |
| `db migration list --remote` | Before: three pending; after: three matching versions |
| `db db push --remote --dry-run` | Before: exactly three files; after: none pending |
| `db db push --remote --skip-vault --yes` | Three original migrations applied successfully |
| `supabase:verify-schema -- jaeyyqkkddzunxxtxwkb` | Remote definitions/grants match migrations |
| `db db lint --remote --schema public,private --fail-on error` | No schema errors |
| `db db advisors --remote --type all --fail-on error` | No ERROR findings; warnings described below |
| Read-only `config diff --remote` | Hosted Auth/Data API differences inspected; no config writes |
| `supabase:inspect -- jaeyyqkkddzunxxtxwkb` | Real key/Auth/Data API/bucket and private-schema checks |
| `supabase:validate -- jaeyyqkkddzunxxtxwkb http://127.0.0.1:3100` | Live Auth, actions/proxy, ownership, Storage, transactional stock/snapshots and independent numbering checks passed; fixtures removed |
| `db:types:remote -- jaeyyqkkddzunxxtxwkb` | Actual official remote types generated and checked before saving |
| `db:types:foundation -- --check` | Offline semantic type verification passed |
| Negative type-check probe | Deliberately changed field type correctly rejected |
| `npm run check` | Lint, strict type checking, all 15 offline tests and production build passed |
| `env:audit -- --build` | Ignore rules and environment shapes valid; no configured secret occurrences in scanned project/client files |
| `npm audit` | Zero known vulnerabilities at validation time |
| Final read-only cleanup queries | No validation accounts, uploads, products or orders persisted; administrator count zero |

Commands prefixed `db` above run through `npm run db --`; the other named scripts
run through `npm run`. The unit test count is separate from live integration checks.
The remote GitHub Actions workflow itself has not run because no repository/remote
has been created in this workspace.

## 9. Remaining manual configuration and warnings

1. Provision the intended administrator through Supabase Auth and the existing
   trusted SQL bootstrap instructions. Verify positive admin login, catalogue
   uploads and immediate membership revocation with the actual account.
2. Confirm signup policy. Align hosted password requirements with the intended
   twelve-character minimum; configure SMTP, templates, rate limits and admin MFA.
   Advisors reported leaked-password protection disabled during the test run;
   review/enable it where the plan supports it.
3. Add exact development/deployment callback URLs in Auth redirect settings. Set
   canonical HTTPS `APP_URL` and production Site URL when a deployment exists.
   Verify real email/PKCE callbacks and deployed HTTPS/browser cookie behaviour.
4. Review the two pre-existing advisor warnings for client execution of
   `public.rls_auto_enable()`. It is the platform event-trigger helper; it was
   preserved rather than changing an unrelated object during integration.
5. Advisors also flag 21 intentional additive admin/public-or-owner SELECT policy
   combinations for performance. Ownership remains enforced and tests pass. Review
   consolidation with workload evidence; no policies were weakened or disabled.
6. Run shared-stock race/deadlock tests in a dedicated disposable environment before
   accepting checkout traffic. Preserve exact financial/checkout requirements from
   Phase 1, including cross-row totals, payment verification and refund caps.

## 10. Phase 2 readiness

**Ready for Phase 2 development** on this connected foundation: schema, grants,
client configuration and existing auth flows have actual-project verification.
The remaining admin/dashboard setup can be completed before enabling management
operations. This is not a commerce-launch approval: positive admin access, real
email/deployed browser behaviour and shared-stock concurrency remain unverified,
and checkout/payment functionality is outside this phase.

Start Phase 2 with administrator setup and catalogue/variant management, then
published catalogue presentation. Use the existing transaction/security boundaries
for later carts and checkout rather than exposing direct financial writes.
