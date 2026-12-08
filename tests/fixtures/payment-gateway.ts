import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  PaymentGateway,
  VerifiedPaymentEvent,
} from "../../src/features/payments/contracts";
// Only unit/integration fixtures import this module. No production registration,
// environment toggle, public fake-success URL or actual provider endpoint exists.
export class FixtureGateway implements PaymentGateway {
  readonly provider = "fixture_gateway";
  readonly checkoutOrigins = ["https://payments.example.invalid"];
  requests: { idempotencyKey: string }[] = [];
  constructor(
    private readonly secret: string,
    private readonly timeout = false,
  ) {}
  async createPayment(input: Parameters<PaymentGateway["createPayment"]>[0]) {
    this.requests.push({ idempotencyKey: input.idempotencyKey });
    if (this.timeout) throw new Error("Fixture timeout");
    return {
      providerReference: `fixture-${input.orderId}`,
      redirectUrl: `https://payments.example.invalid/checkout/${input.orderId}`,
    };
  }
  sign(raw: Uint8Array, timestamp = Math.floor(Date.now() / 1000)) {
    const signature = createHmac("sha256", this.secret)
      .update(`${timestamp}.`)
      .update(raw)
      .digest("hex");
    return new Headers({
      "x-fixture-signature": signature,
      "x-fixture-timestamp": String(timestamp),
    });
  }
  async verifyWebhook({
    rawBody,
    headers,
  }: Parameters<
    PaymentGateway["verifyWebhook"]
  >[0]): Promise<VerifiedPaymentEvent> {
    const stamp = Number(headers.get("x-fixture-timestamp")),
      provided = headers.get("x-fixture-signature") ?? "";
    if (
      !Number.isInteger(stamp) ||
      Math.abs(Date.now() / 1000 - stamp) > 300 ||
      !/^[a-f0-9]{64}$/.test(provided)
    )
      throw new Error("Invalid signature");
    const expected = createHmac("sha256", this.secret)
      .update(`${stamp}.`)
      .update(rawBody)
      .digest();
    if (!timingSafeEqual(expected, Buffer.from(provided, "hex")))
      throw new Error("Invalid signature");
    return JSON.parse(
      Buffer.from(rawBody).toString("utf8"),
    ) as VerifiedPaymentEvent;
  }
}
