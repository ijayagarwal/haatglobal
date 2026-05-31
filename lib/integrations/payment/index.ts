import { MockPaymentProvider } from "./mock";
import type { PaymentProvider } from "./types";

/**
 * Factory — returns the PaymentProvider chosen by env. `PAYMENT_PROVIDER=real`
 * (Razorpay International or Stripe) wires in at P4.C001-010; until then we
 * throw loudly so a prod misconfig doesn't silently pretend to charge
 * a card.
 */

let singleton: PaymentProvider | null = null;

export function getPaymentProvider(): PaymentProvider {
  if (singleton) return singleton;
  const choice = process.env.PAYMENT_PROVIDER ?? "mock";
  if (choice === "real") {
    throw new Error(
      "PAYMENT_PROVIDER=real is not yet implemented. Set PAYMENT_PROVIDER=mock or wire a real provider in lib/integrations/payment/.",
    );
  }
  singleton = new MockPaymentProvider();
  return singleton;
}

export type {
  ConfirmIntentInput,
  ConfirmIntentResult,
  CreateIntentInput,
  PaymentIntent,
  PaymentIntentStatus,
  PaymentMethodInput,
  PaymentProvider,
  WebhookVerification,
} from "./types";
