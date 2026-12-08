# Phase 1 completion report

This is the historical Phase 1 report. See [Phase 1.5](phase-1.5-report.md) for the
current connected-project, remote migration and integration verification status.

## Delivered

The initially empty project now has a strict TypeScript Next.js App Router
foundation, React, Tailwind v4 theme/PostCSS configuration, accessible shared shell,
minimal holding page and generic error handling. Password sign-in/out, PKCE code
exchange, cookie refresh, user/admin guards and protected placeholder pages exist.
Catalogue and customer-order query services demonstrate server/data boundaries.
No full storefront or management dashboard was built.

Three CLI-created versioned migrations establish 29 public application tables and
two private tables. The database covers identities, saved addresses, brands and
categories, product-local colour galleries, sizes and unique colour-size variants,
variant inventory, registered/guest carts, expiring stock holds, order/item/discount
snapshots, sequence-generated order/invoice numbers, payments, refunds, webhook-event
deduplication, delivery zones, status history, promotions, sections, banners and
store settings. Detailed relationships are in `database.md`.

All application tables have RLS. Explicit grants, owner checks, live private admin
membership, published-product policies and private Storage buckets are implemented.
Only server-role callers can use the transactional stock RPCs. Customer roles cannot
write orders, payment state or inventory. Service credentials are isolated in a
`server-only` module; current routes do not use the privileged factory. Guest
tracking token storage exists, but no tracking endpoint is enabled.

## Files created

The workspace was empty. All project files were created in this phase; no previous
implementation was overwritten.

| Location | Contents |
| --- | --- |
| Root config | `package.json`, lockfile, strict `tsconfig.json`, `next-env.d.ts`, `next.config.ts`, ESLint/PostCSS config, `.nvmrc`, `.editorconfig`, `.gitignore`, `.env.example` |
| `src/app` | Storefront holding page, login, account/admin placeholders, admin guard layout, callback route, global layout/styles, error/not-found UI |
| `src/components/ui` | Reusable accessible native button |
| `src/features` | Auth form/actions/guards, published catalogue and owned-order queries, payment contracts, feature boundary guide |
| `src/lib` | Public/server env validation, three Supabase client factories, auth validators, safe redirect allowlist, exact-money utilities and typed errors |
| `src/types` | Schema-derived public database types and relationships |
| `src/proxy.ts` | Session refresh/cookies and private cache headers |
| `supabase` | Local CLI config, three migrations, empty seed, commented admin bootstrap instructions |
| `scripts` | Embedded PostgreSQL migration harness and introspection-based type generator/checker |
| `tests` | Database RLS/integrity/reservation/Storage policy and validation tests |
| `.github/workflows/ci.yml` | Node 24 install/schema-type-check/lint/typecheck/tests/build workflow, pinned action commits; remote workflow has not run yet |
| `README.md`, `docs` | Architecture/decisions, schema, security, env/development/migrations/Vercel runbook, payment plan and this report |

## Verification performed

| Command or check | Result |
| --- | --- |
| Node/npm/Git discovery and parent `AGENTS.md` search | Node 24.19.0, npm 11.17.0 and Git available; no applicable parent instructions or existing project files found |
| npm registry versions/peer-dependency inspection | Exact stable compatible versions pinned; TS 7/ESLint 10 initial lint conflict resolved by using TS 6.0.3/ESLint 9.39.5 |
| `npm install`, `npm ls --depth=0` | Installed and dependency tree consistent |
| Supabase CLI 3.2.0 `--help`, `init`, `migration new` | CLI/config and three migration files generated; no hosted connection |
| `npm run db:types:foundation -- --check` | Migrations execute; 29 public table/four RPC types match checked-in file |
| `npm run lint` | Passed with zero warnings |
| `npm run typecheck` | Passed strict TypeScript and Next route type generation |
| `npm test` | 13 tests passed, including real PostgreSQL role/RLS execution in PGlite |
| `npm run build` | Optimized production build passed; account/admin/login/callback are dynamic, holding page is static |
| `npm run check` | Combined lint/typecheck/tests/build passed |
| `npm audit` and production dependency audit | Zero known vulnerabilities at verification time |
| Production HTTP smoke on port 3100 | `/` and `/login` 200; anonymous `/account` and `/admin` 307 to `/login`; missing route 404; baseline headers and compiled Tailwind CSS verified |
| `npm run db -- status` | Blocked: Docker/Podman is not installed |
| `npm run db -- db advisors --type security --fail-on error` | Blocked: no local PostgreSQL at port 54322 |

Database tests cover table RLS/grants, hidden drafts/children, admin membership and
immediate revocation, customer ownership and reassignment, guest order isolation,
immutable order/item/invoice/history records, money/variant/number constraints,
idempotent reservations and consumption, overselling rejection, release and expiry,
Storage object policies and inaccessible guest tracking hashes.

PGlite is a real embedded PostgreSQL engine, but its minimal Auth/Storage schemas
are test doubles. The tests are sequential. They do not prove actual Supabase Auth
cookies, PostgREST API behaviour, Storage HTTP delivery or multi-connection races.
No hosted migration, Vercel deployment or payment integration was attempted.

## Manual setup and remaining limits

Install Docker for the full local Supabase stack or configure a development cloud
project; supply its real URL/publishable key; migrate and run SQL lint/advisors.
Create/invite the administrator, grant its UUID through trusted SQL, configure Auth
redirects/password/email/rate-limit settings, and test two real customer sessions.
Set up Vercel Node 24 and environment values according to `development.md`.

No operational products, delivery fees, promotions, tax rates, users or secrets are
seeded. Only supplied business contact settings are initialized. Missing backend
configuration permits the holding page but disables sign in. ESLint 9 is deprecated
upstream but remains compatible with this Next lint dependency tree; upgrade it
alongside the peer dependencies when support permits.

Cart/checkout HTTP operations, final checkout transaction, customer signup/recovery,
admin editors, invoice PDF generation, asset signing, guest tracking endpoint,
payment adapters/webhooks, refund totals, promotion redemption enforcement, strict
state-transition rules, legal invoice/tax policy, production abuse controls and
multi-connection concurrency tests remain future work. Implementations must follow
the transactional/security protocols documented here before accepting real orders.

## Recommended Phase 2 sequence

1. Connect development Supabase; run reset/migration, lint/advisor and real HTTP/Auth
   integration checks, then concurrency tests with multiple PostgreSQL connections.
2. Build the admin catalogue editor, colour galleries, size/variant inventory
   management and private asset upload/signing workflow with guard/validation tests.
3. Build the public product/category listing and product-detail experience using
   published-only query services, accessible variant selection and exact prices.
4. Implement registered/guest cart services and the single transactional checkout
   RPC; confirm delivery/promotion/tax policies and validate cross-row totals.
5. Select a gateway and implement its sandbox adapter, verified idempotent webhooks,
   late-payment recovery and refund reconciliation before enabling payments.
6. Add customer order history, scoped guest tracking and legal invoice/PDF workflows;
   complete MFA, rate-limit, monitoring, backup/restore and launch verification.
