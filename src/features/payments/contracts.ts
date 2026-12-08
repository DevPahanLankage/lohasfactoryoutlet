import type { Money } from "@/lib/money";

/** Adapters must use official provider APIs, verified merchant credentials and
 * provider idempotency. The production registry is empty until sandbox approval. */
export interface PaymentGateway {
  readonly provider: string;
  createPayment(input: {
    orderId: string;
    amount: Money;
    currency: "LKR";
    idempotencyKey: string;
    returnUrl: string;
  }): Promise<{ providerReference: string; redirectUrl: string }>;
  verifyWebhook(input: {
    rawBody: Uint8Array;
    headers: Headers;
  }): Promise<VerifiedPaymentEvent>;
  /** Approved hosted checkout origins, never arbitrary browser URLs. */
  readonly checkoutOrigins: readonly string[];
  verifyPayment?(input: {
    providerReference: string;
    orderId: string;
  }): Promise<VerifiedPaymentEvent | null>;
  requestRefund?(input: {
    providerReference: string;
    amount: Money;
    currency: "LKR";
    idempotencyKey: string;
  }): Promise<{ providerReference: string }>;
}

export interface VerifiedPaymentEvent {
  provider: string;
  eventId: string;
  providerReference: string;
  orderId: string;
  amount: Money;
  currency: "LKR";
  status: "succeeded" | "failed" | "refunded";
  refundReference?: string;
  refundAmount?: Money;
}
