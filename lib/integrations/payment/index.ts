import { env } from "@/lib/env";
import { MockPaymentProvider } from "./mock";
import { createPayPalProviderFromEnv } from "./paypal-env";
import { createRazorpayProviderFromEnv } from "./razorpay-env";
import { createStripeProviderFromEnv } from "./stripe-env";
import type { PaymentProvider } from "./types";

/**
 * Factory — returns the PaymentProvider chosen by env. Single-instance
 * per process (idempotent across imports) so test cards stay
 * deterministic within a session.
 *
 * - PAYMENT_PROVIDER=mock     → MockPaymentProvider (default)
 * - PAYMENT_PROVIDER=razorpay → RazorpayProvider (built from env creds)
 * - PAYMENT_PROVIDER=stripe   → StripeProvider (built from env creds)
 * - PAYMENT_PROVIDER=paypal   → PayPalProvider (built from env creds)
 */

let singleton: PaymentProvider | null = null;

export function getPaymentProvider(): PaymentProvider {
  if (singleton) return singleton;
  switch (env.PAYMENT_PROVIDER) {
    case "razorpay":
      singleton = createRazorpayProviderFromEnv();
      break;
    case "stripe":
      singleton = createStripeProviderFromEnv();
      break;
    case "paypal":
      singleton = createPayPalProviderFromEnv();
      break;
    case "mock":
      singleton = new MockPaymentProvider();
      break;
  }
  return singleton;
}

/**
 * Test-only: reset the cached singleton so a fresh env can be picked
 * up between cases. Not used in production — the singleton is the
 * desired runtime behaviour there.
 */
export function _resetPaymentProviderForTests(): void {
  singleton = null;
}

/** What the active provider's UI surface should look like ("mock" → haat
 *  card form, "razorpay" → hosted Checkout button). Read in /checkout
 *  to gate the conditional render. */
export function activePaymentProviderName(): PaymentProvider["name"] {
  return getPaymentProvider().name;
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
