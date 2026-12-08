import "server-only";
import type { PaymentGateway } from "../contracts";

// Register only a real adapter reviewed against official documentation and
// verified in its provider sandbox. Environment names cannot instantiate code.
// Test fixtures are injected into the processor; never registered here.
const gateways: ReadonlyMap<string, PaymentGateway> = new Map();
export function getGateway(provider: string): PaymentGateway | null {
  return gateways.get(provider) ?? null;
}
export function getConfiguredGateway(): PaymentGateway | null {
  return getGateway(process.env.PAYMENT_PROVIDER ?? "");
}
