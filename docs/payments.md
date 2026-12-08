# Payment adapter boundary

Phase 2C implements initiation leases, immutable amounts, a server-only adapter
registry, raw-body verified webhook processing and transactional events, stock,
orders, refunds and invoices. **No real provider is registered.** The form and
server prevent order placement without one. No fake-success switch exists.

## Selected provider checklist

1. Obtain official API/signature documentation, Sri Lankan merchant eligibility,
   LKR settlement support, sandbox merchant identity and secrets. Confirm hosted
   checkout, initiation idempotency, expiry, verification, retries and refunds.
2. Implement `PaymentGateway` under `src/features/payments/server/` with
   `server-only`. Use decimal money, the persisted idempotency key and exact allowed
   HTTPS checkout origins. Validate merchant identity and official status mappings.
3. `verifyWebhook` verifies exact raw bytes, documented signatures/timestamps/replay
   windows and any required server query. Only then return `VerifiedPaymentEvent`.
   Shared processing validates its contract; SQL independently checks provider,
   reference, order, exact amount/LKR and replay consistency.
4. Implement uncertain-initiation reconciliation, late-capture handling and actual
   refund requests/idempotency. Optional `verifyPayment`/`requestRefund` contracts
   are extension points; there is no generic reconciliation/refund worker. An
   admin refund-pending state is a work item, not a completed refund.
5. Register the real adapter in `server/registry.ts`; add validated server-only
   configuration for documented requirements. Reserved `PAYMENT_*` variables alone
   cannot register a gateway. Never put secrets in source, logs or `NEXT_PUBLIC_`.
6. Configure HTTPS `/payments/webhooks/<provider>` and canonical
   `/payments/return?order=<uuid>`. Return only redirects to private order access.
   Test the real sandbox: success, failure, abandonment, invalid/stale signatures,
   changed bytes, duplicates/reordering, wrong merchant/reference/amount/currency,
   timeouts, late capture, partial/full refunds and concurrent event delivery.
7. Confirm legal invoice/tax details, reservation TTL, late-payment/refund policy
   and reconciliation ownership before enabling purchasing. Run regression tests
   and deploy separately.

External requests happen after checkout commits. A 60-second lease prevents
concurrent initiation; uncertain results retain the same key and require review.
Verified events lock order/payment/stock, deduplicate event IDs/body hashes, and
consume stock/issue one invoice. Late captures after expiry/cancellation never
consume stock or create paid invoices; they enter refund review. Verified refund
events serialize cumulative amounts against capture but do not issue external
refunds or automatically restock.

## KOKO and excluded methods

No official KOKO API documentation or merchant credentials exist in the repository.
The [official KOKO site](https://paykoko.com/) offers merchant onboarding; public
marketing information is insufficient for an API adapter. Obtain official details
and follow the same checklist. KOKO is not a working checkout option.

COD and bank-transfer checkout are unsupported. Bank transfer remains WhatsApp
enquiry, with no proof upload. Fixture adapters stay in `tests/fixtures/` and never
enter the production registry. No card numbers or CVV are collected/stored.
See [commerce operations](commerce.md) for states, invoices and validation commands.
