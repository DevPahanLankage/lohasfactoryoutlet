# Architecture and decisions

## Application boundaries

Phase 2D adds `features/store` for management contracts/defaults, guarded CRUD,
private banner uploads/previews and existing-projection extensions. Customer
profile/history services remain session-bound under `features/orders`. Public
business content and homepage configuration are read dynamically. See
[store operations](store-management.md) for boundaries and the postponed payment
integration. No additional database client or discount engine is introduced.

Next.js App Router runs on the Vercel Node.js runtime. Server Components are the
default; Client Components are limited to interactive forms and error recovery.
The UI includes the editorial storefront, public catalogue and product detail,
sign-in/registration, bag/checkout/private orders, a protected account boundary and
the administrator catalogue/order/settings workspace.
English, LKR and Asia/Colombo are the initial
locale choices. Database timestamps are `timestamptz` and stored as instants.

```mermaid
flowchart TD
  Browser[Browser: public UI and interactive forms] --> Routes[Next.js routes and server actions]
  Routes --> Auth[Verified Auth user and server authorization]
  Auth --> Services[Feature server services and validation]
  Services --> Session[Session-bound Supabase client]
  Session --> RLS[PostgreSQL grants and RLS]
  Services --> Privileged[Privileged client: narrow authorized operations]
  Privileged --> RPC[Guarded admin and published catalogue RPCs]
  RPC --> DB[(PostgreSQL)]
  RLS --> DB
  Services --> Payments[Provider-neutral payment boundary: real adapter required]
  Privileged --> Storage[Private Supabase Storage: publication or admin checks]
```

The ordinary client carries the user's session and respects RLS. The existing
`server-only` privileged factory now powers guarded administrator catalogue services.
Every caller verifies the session and membership before using it, and narrow SQL
RPCs repeat the live membership check using the server-derived actor UUID. The
browser cannot execute those service-only RPCs. Commerce, webhook and invoice
services add scoped ownership and verified-event authorization; a service key alone is
never caller authorization. See [the admin runbook](admin-catalogue.md).

Public catalogue services reuse that factory through three fixed, read-only,
service-only SQL projections. Publication, active variant/taxonomy and output
allowlists define their public authorization. Raw inventory/reservations and order
details never leave those services. The media route rechecks publication before
accessing cached, resized image bytes. No shared stock or publication cache is
introduced. See [the storefront runbook](storefront.md).

## Directory structure

```text
src/
  app/
    (storefront)/              Editorial home, catalogue, products, brands, contact
    (auth)/login/               Sign-in page
    (customer)/account/         Authenticated account boundary
    (admin)/admin/              Dashboard/catalogue/taxonomy/inventory and image API
    auth/callback/             PKCE code exchange, allowlisted destination
    layout.tsx                 Shared accessible shell and metadata
    globals.css                Tailwind v4 CSS configuration and theme
    error.tsx, not-found.tsx    Generic error and missing-page UI
  components/ui/               Small reusable presentation primitives
  features/
    admin/                     Catalogue contracts, guarded services and admin UI
    auth/components/           Interactive sign-in form
    auth/server/               Guards and server actions
    catalogue/                 Public contracts, queries, media and interactive UI
    orders/server/             Owner-filtered customer order query
    payments/                  Provider boundary and empty real-provider registry
    README.md                  Current and future feature locations
  lib/
    env/                       Public versus server-only lazy configuration
    supabase/                  Browser, request/session and privileged clients
    validation/                Zod input schemas and redirect allowlist
    errors.ts                  Typed errors and action result convention
    money.ts                   Decimal validation, bigint minor units, display
  types/database.ts            Official remote-generated Supabase database types
  proxy.ts                     Cookie refresh and private cache headers
supabase/
  migrations/                  Ordered, atomic, versioned migrations
  config.toml                  CLI-generated local configuration, hardened defaults
  bootstrap-admin.sql          Manual membership instructions, no seeded user
  seed.sql                     Empty by intention
scripts/                       Migration test harness and type bootstrap tool
tests/                         PostgreSQL security/integrity and input tests
docs/                          Architecture and operating runbooks
```

Commerce uses the existing storefront route group and `features/commerce` for bag,
checkout, private order/invoice services and admin order/settings components.
`features/payments/server` contains initiation/verified-event orchestration and an
empty real-provider registry. Atomic SQL RPCs reuse the original holds and snapshot
invariants. See [commerce operations](commerce.md) for current routes and boundaries.

## Decisions

| Decision | Reason and consequence |
| --- | --- |
| Next.js 16.4.6, React 19.3.1, Tailwind 4.3.5 | Stable registry versions verified during implementation; native App Router and CSS-first Tailwind configuration. No legacy `tailwind.config.js` is needed. |
| TypeScript 6.0.3, ESLint 9.39.5 | Latest compatible majors in this dependency tree. TypeScript 7 and ESLint 10 conflict with current Next lint dependencies. ESLint 9 is upstream deprecated; upgrade the lint chain together when peer support allows it. |
| Supabase JS 2.119.2, SSR 0.12.7, CLI 3.2.0 | Exact versions and lockfile; request-bound SSR cookie integration and v3 explicit remote targeting. |
| Feature-based server services | Business logic does not live in presentation components. SQL holds transactional invariants; services orchestrate validation and integrations. |
| Private membership table | Admin authority is never based on user-editable metadata or an email address. Revocation is checked live on every guarded request and RLS operation. |
| Normalized colour-size variants | One variant and inventory row per combination; a composite FK prevents cross-product colour assignments. Use a real one-size entry where appropriate, not nullable sizes. |
| Separate order/payment statuses | Shipping progress and payment settlement are independent. No browser redirect marks an order paid. |
| Immutable snapshots and database sequences | Historical amounts survive catalogue changes. Concurrent number allocation is handled by PostgreSQL, with gaps permitted. These are internal invoice identifiers until legal numbering requirements are confirmed. |
| Expiring reservation rows, no reserved counter | Availability subtracts live holds while holding inventory row locks. Expiry requires no cleanup job for correctness and avoids counter drift. |
| No payment provider selected | Verified-event/transaction boundaries implemented; real adapter registry empty and checkout gated. See payment plan. |
| Private asset buckets | Draft catalogue images and invoices cannot be downloaded anonymously. Later services authorize short-lived URLs. Public published-image delivery can be introduced deliberately if needed. |
| No ORM or global state library | Supabase typed access plus transactional SQL meets Phase 1 needs with fewer runtime dependencies. |
| Lazy environment validation | Builds and the holding page work before cloud setup. Auth and privileged operations fail closed when their configuration is absent. |

## Validation and errors

Validate external inputs with Zod before database or gateway access, including in
server actions. Use database constraints as the final integrity boundary. Expected
service failures use `AppError`; actions return a discriminated `ActionResult` with
safe user text. Unexpected failures go to the generic route error boundary. Never
send raw SQL, gateway errors, tokens or customer payloads to the browser or logs.
Next.js redirects and `notFound()` must not be swallowed by broad error handling.

Database numerics are typed as `number` by generated Supabase types; **do not use
those values to calculate or verify money in JavaScript**. SQL computes totals in
exact decimal, and financial projections should cast to text at the server/API
boundary. The `Money` convention validates two-digit decimal strings; bigint minor
units are available for exact application comparisons. Serialize bigint as text.

## Deliberately unresolved decisions

Confirm the payment provider and supported LKR settlement/refund flow; tax/VAT
obligations and legal invoice format/numbering; delivery zones, overlap precedence,
fees and free-delivery rules; cancellation/return policy; hold duration versus
payment settlement window; privacy/retention rules; customer signup/recovery and
account verification UX. The schema supports these decisions but does not invent
business values. Tax is an explicit order snapshot, not a configured tax engine.

References checked: [Next.js installation](https://nextjs.org/docs/app/getting-started/installation),
[Tailwind PostCSS setup](https://tailwindcss.com/docs/installation/using-postcss),
[Supabase SSR clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs),
[CLI v3 changes](https://supabase.com/changelog/supabase-cli-v3).
