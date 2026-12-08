# LOHAS Factory Outlet

LOHAS clothing and accessories catalogue for Kadawatha, Sri Lanka. The Next.js
application includes the public storefront, administrator catalogue/inventory
workspace, Supabase Auth, private media delivery and versioned PostgreSQL security
rules. Phase 2C adds persistent carts, transactional checkout/order foundations,
verified-payment boundaries and snapshot PDF invoices. Purchasing stays disabled
until the business selects and verifies a real payment provider.

Phase 1.5 connected the real Supabase project, applied the three original
migrations and verified Auth, RLS, private Storage and transactional inventory
behaviour. See the [integration report](docs/phase-1.5-report.md) for verified scope,
remaining dashboard/admin setup and concurrency limitations.

Phase 2A adds the responsive administrator workspace and complete catalogue,
variant, inventory and private-image management. Start with the
[administrator runbook](docs/admin-catalogue.md) to provision the intended Auth
user; no real administrator identity is created automatically. See the
[Phase 2A report](docs/phase-2a-report.md) for implementation and verification.

Phase 2B adds the editorial homepage, searchable/filterable catalogue, category
and brand browsing, colour-specific product galleries, live size availability,
WhatsApp enquiries and publication-checked private image delivery. See the
[storefront runbook](docs/storefront.md) and [Phase 2B report](docs/phase-2b-report.md).

Phase 2D completes promotion, homepage, banner and business-content management,
customer profiles and private account order history. See
[store management](docs/store-management.md) and the [Phase 2D report](docs/phase-2d-report.md).
Payments remain postponed and disabled.

## Quick start

See [commerce operations](docs/commerce.md), the [Phase 2C completion report](docs/phase-2c-report.md)
and [store management](docs/store-management.md) for the current implementation;
[payment provider requirements](docs/payments.md) records the remaining payment work.
No administrator is created automatically and no deployment is performed by these phases.

Use Node.js 24 LTS and npm 11. Dependencies are pinned; commit `package-lock.json`.

```powershell
npm ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

Open <http://localhost:3000>. The storefront needs the configured Supabase URL,
publishable key, server-only secret and applied migrations. With missing/unavailable
configuration it displays recovery/contact states. Set canonical `APP_URL` for
product enquiry links and upload origin checks, then restart/rebuild.
Never commit `.env.local` or a secret key. No credentials are included.

```powershell
npm run check
```

This runs lint, strict type checking, PostgreSQL/validation tests and a production
build. PostgreSQL tests use PGlite and need no Docker or cloud credentials.
For a full local Supabase stack, install Docker Desktop and follow the runbook.

## Read next

- [Architecture and decisions](docs/architecture.md)
- [Database tables, relationships and checkout protocol](docs/database.md)
- [Authentication, authorization and RLS](docs/security.md)
- [Environment, development, migrations and Vercel deployment](docs/development.md)
- [Provider-independent payment integration plan](docs/payments.md)
- [Phase 1 completion report and Phase 2 priorities](docs/phase-1-report.md)
- [Phase 1.5 integration and validation report](docs/phase-1.5-report.md)
- [Administrator provisioning and catalogue operations](docs/admin-catalogue.md)
- [Phase 2A completion report](docs/phase-2a-report.md)
- [Public storefront operations](docs/storefront.md)
- [Phase 2B completion report](docs/phase-2b-report.md)
- [Cart, checkout and order operations](docs/commerce.md)
- [Phase 2C completion report](docs/phase-2c-report.md)
- [Store management and customer operations](docs/store-management.md)
- [Phase 2D completion report](docs/phase-2d-report.md)
- [Feature implementation boundaries](src/features/README.md)

Business information in the public site and initial settings comes only from
the supplied brief. There are no seeded products, sales metrics, fees, promotions,
administrators, passwords or payment-provider assumptions.
