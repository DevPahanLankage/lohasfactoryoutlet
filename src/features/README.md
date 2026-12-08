# Feature boundaries

Routes compose presentation and call server-only services. Services validate input,
verify sessions/ownership/membership and call the existing request or privileged
Supabase factories. Service-only SQL RPCs repeat critical ownership/admin checks.
Never export secrets, raw database errors or privileged clients to browser modules.

| Feature | Implemented | Remaining boundary |
| --- | --- | --- |
| `auth` | Password sign-in/out, registration, callback, cart merge, user/admin guards | Recovery/MFA UI, deployed email validation |
| `catalogue` | Editorial storefront, filters, galleries, live variants, private media, enquiries, add-to-bag | Further merchandising |
| `admin` | Catalogue/taxonomy/inventory CRUD and private image cleanup | Additional content/promotion editors |
| `commerce` | Guest/account carts, quote/checkout, atomic holds/orders, private access, paid PDFs, admin orders/settings/alerts | Real-provider launch |
| `payments` | Initiation leases, verified-event/webhook boundary, secure return, empty real-provider registry | Selected official adapter, reconciliation and external refunds |
| `orders` | Existing owner-filtered customer query | Extended account history/tracking |
| `store` | Promotions, homepage/defaults, private banners, business/public content and current offers | Business content and staging acceptance |

Phase 2D adds session-bound profile editing and owned order history under `orders`;
guest access and paid invoice authorization remain in `commerce`. See
[store operations](../../docs/store-management.md) for the current management workflow.

Commerce services share ownership checks under `commerce/server`. Existing stock
RPCs remain authoritative; checkout uses deterministic locks and atomic snapshots.
Money must be decimal text across SQL/TypeScript boundaries and BigInt for exact
application arithmetic. Never calculate settlement using JavaScript floats.
See [commerce operations](../../docs/commerce.md) and [security](../../docs/security.md).
