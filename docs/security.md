# Authentication, authorization and RLS

Phase 2D management services use verified administrators plus service-only invoker
RPCs that repeat membership checks. Customer profile/history uses session-bound
queries with explicit ownership and existing RLS. Public banner object paths are
denied by column grants; image previews are guarded/private. No payment boundary
or financial snapshot protection was relaxed. See [the current report](phase-2d-report.md).

Phase 2C adds server-only commerce RPCs, hashed guest capabilities, ownership checks,
database rate limits, origin checks and paid-only private PDFs while preserving
existing RLS. Live password/session/proxy tests were rerun; independent stock races
now pass. See [the Phase 2C report](phase-2c-report.md) for current verification and
remaining real-provider/HTTPS/email limitations. Earlier phase-specific notes below
remain historical; there is still no automatically created administrator.

## Identity and authorization

Supabase Auth owns passwords and sessions. The app implements password sign in,
sign out and PKCE code exchange; there is no custom credential store. The proxy
refreshes cookies on auth/account/admin routes and forwards SSR cache headers.
`getUser()` verifies against Supabase Auth; `getSession()` is never used to authorize.
Account/admin routes force dynamic rendering and have private, no-store headers.
Server Component clients are per-request and never shared between users.

`requireUser()` rejects unauthenticated access with a login redirect.
`requireAdmin()` additionally checks `public.is_admin()`, which delegates to the
non-exposed `private.is_admin()` helper. That fixed-search-path SECURITY DEFINER
helper checks `auth.uid()` against `private.admin_users` and returns a boolean.
It accepts no identity argument, and anonymous roles cannot execute it. Its direct
EXECUTE grant to authenticated is necessary for RLS evaluation, not a table grant.
The public wrapper is SECURITY INVOKER. Page guards map forbidden access to 404.
Every future admin server action and data service must call `requireAdmin()` itself;
an admin layout does not protect endpoints or actions.

Create/invite one administrator through Supabase Auth, then grant membership using
the SQL editor as a trusted database owner. See `supabase/bootstrap-admin.sql`.
No signup field, frontend state, email allowlist or `user_metadata` value grants
admin access. Membership deletion takes effect on the next query without waiting
for JWT refresh. There is no public role-management function. Multiple memberships
are structurally possible, but only one should be provisioned initially.

Local signup and anonymous Auth sign-ins are disabled in CLI config. Optional
customer accounts are supported by the schema and sign-in foundation, but customer
signup/recovery UI is deferred. Guest checkout does not require an anonymous Auth
account. Hosted Auth settings must be configured separately; the file is not proof
that the cloud project uses these settings.

## Grants and policy matrix

All 29 public tables plus all three private tables enable RLS. Migrations explicitly
reset public table/sequence grants. Local Data API auto-exposure is disabled and
the private schema is absent from exposed schemas. No public client writes orders,
payments, refunds, stock, carts or reservations. Grants and RLS are separate controls.

| Data | Anonymous | Customer session | Admin session | Trusted server |
| --- | --- | --- | --- | --- |
| Active products, public categories/brands, related images/colours/variants | Published rows | Published rows | All rows + editorial CRUD | All |
| Sizes and store contact settings | Read | Read | CRUD | All |
| Homepage sections, banners, delivery zones | Active/current rows | Active/current rows | CRUD | All |
| Promotions and product scopes | None | None | CRUD | All |
| Profiles | None | Own read/insert/update | Read all; own insert/update | All |
| Addresses | None | Own CRUD | Read all; own CRUD | All |
| Carts | None | Own safe columns; no guest hash | Safe columns only | All |
| Cart items | None | Own cart read | Read | All |
| Orders, items, discounts, invoices, status history | None | Own order read | Read | Writes subject to integrity triggers |
| Inventory, payment attempts, refunds, events, holds/items | None | No visible rows | Read | All subject to constraints |
| `private.admin_users` | None | Boolean helper only | Boolean helper only | SELECT for live authorization; membership writes remain database-owner SQL only |
| `private.order_access_tokens` | None | None | None | CRUD |
| `private.storage_cleanup_jobs` | None | None | None | Guarded server outbox operations |
| Catalogue Storage bucket | None | None | Object CRUD | All |
| Invoice Storage bucket | None | None | None | All |

Ownership predicates use `(select auth.uid())`. UPDATE policies include both USING
and WITH CHECK, preventing identity reassignment. Child reads check owned parents.
Public child catalogue reads additionally check published products. Admin read
policies are additive but do not grant administrative writes to financial tables.
All definer, trigger and public RPC functions have explicit execution permissions.

## Secret and guest-access handling

`SUPABASE_SECRET_KEY` is server-only, read only by a module importing `server-only`.
It has no `NEXT_PUBLIC_` prefix and is never used by browser or session clients.
The privileged factory disables persisted sessions. Guarded admin server services
and the authenticated image route now use it; browser code never imports it.
Keep it in local ignored files or Vercel runtime secrets. Never log keys or tokens.

For future guests, generate at least 32 random bytes for the opaque cart/tracking
credential; persist only SHA-256 hashes (`guest_token_hash` / private token table).
Use Secure, HttpOnly, SameSite cookies for cart secrets in production. Tracking
credentials need scoped expiry/revocation and a rate-limited server endpoint with
constant-time hash comparison, generic failures, a minimal response projection and
no shared caching. Never accept an order number/email pair as proof of ownership,
and never automatically attach a guest order to an account because emails match.
No guest tracking or checkout endpoint exists in Phase 1.

Catalogue/invoice buckets are private, with file-size and MIME limits. Storage
paths in catalogue rows do not grant download access. A future signing endpoint
must check publication or customer order ownership before issuing a short-lived
URL. Invoice bucket access remains server-only. MIME declarations alone do not
validate content; future upload services must inspect files and reject active
content. No upload/signing/PDF endpoint is implemented.

## Request security and operational requirements

Auth form inputs are validated server-side and return generic credential errors.
The callback uses a configured canonical origin and only `/account` or `/admin`
destinations; client-supplied absolute redirects are ignored. Next server actions
retain the framework's origin protections; no broad `allowedOrigins` setting is
added. Mutating operations use POST actions, not GET routes. Auth responses are
uncacheable. Baseline frame, MIME sniffing, referrer and permissions headers are set.

For deployment configure Supabase Auth rate limits and email delivery; apply
Vercel/Supabase abuse controls to login. MFA enrollment/enforcement, session-id
revocation checks for sensitive admin operations, a tested nonce-based CSP and
application monitoring are outstanding hardening work before launching commerce.
No in-memory serverless rate limiter is presented as production protection.

Payment verification and webhook rules are in `payments.md`. No endpoint trusts
a payment browser redirect because no payment endpoint is enabled.

## Verification scope

Phase 2B adds fixed published-only projections and a live-authorized image proxy.
Anonymous/customer roles cannot execute the new RPCs or read raw inventory;
application responses expose only sellable quantity. Private image signing paths
come solely from authorized database records. See [the storefront runbook](storefront.md)
and [verification report](phase-2b-report.md). Actual private Storage signing and
byte-for-byte round-trip downloads were checked with a uniquely named probe that
was removed; public product fixtures were never seeded remotely.

Tests execute the actual migrations in PGlite PostgreSQL, change SQL roles and JWT
identity, and exercise RLS, grants, ownership reassignment, admin revocation,
immutable history/snapshots, reservation permissions and private Storage policies.
Supabase-owned Auth/Storage schemas in those offline tests are minimal test doubles.
Phase 1.5 additionally verified real password sign-in/out, session rotation and
proxy cookie refresh, customer isolation in PostgREST/SQL, protected routes,
metadata-based escalation rejection, private Storage downloads, transactional stock
and immutable snapshots against the actual project. Two overlapping independent
PostgreSQL connections allocated distinct order-sequence values.

No administrator was created, so positive administrator login/storage upload and
live membership revocation remain unverified. Shared-variant stock races, real
email/PKCE delivery and deployed HTTPS/cookie behaviour remain separate checks.
At the Phase 1.5 audit, hosted signup was enabled with a six-character minimum password and no
additional callback redirects; those dashboard settings were not changed.
The existing platform helper and intentional additive SELECT policies produce
advisor warnings documented in [the Phase 1.5 report](phase-1.5-report.md).

References: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[SSR clients and caching](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs),
[Storage access control](https://supabase.com/docs/guides/storage/security/access-control).
