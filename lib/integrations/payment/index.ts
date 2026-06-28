import { env } from "@/lib/env";
import { MockPaymentProvider } from "./mock";
import { createPayPalProviderFromEnv } from "./paypal-env";
import { createRazorpayProviderFromEnv } from "./razorpay-env";
import { createStripeProviderFromEnv } from "./stripe-env";
import type { PaymentProvider } from "./types";

/**
 * Payment provider factory.
 *
 * Two modes, driven by PAYMENT_PROVIDER:
 *
 *   • Single (mock / razorpay / stripe / paypal) — one method at
 *     checkout, as before.
 *   • multi — buyer-choice checkout: every configured live provider
 *     (Razorpay + PayPal) is offered and the buyer picks per order.
 *     getEnabledPaymentMethods() returns the list; the confirm actions
 *     each ask for THEIR provider by name (the buyer's choice routes
 *     the verify/capture call).
 *
 * Providers are cached per-name so test cards stay deterministic within
 * a process and the SDK clients aren't rebuilt on every request.
 */

export type PaymentMethodName = "razorpay" | "stripe" | "paypal" | "mock";

const cache = new Map<PaymentMethodName, PaymentProvider>();

function build(name: PaymentMethodName): PaymentProvider {
  switch (name) {
    case "razorpay":
      return createRazorpayProviderFromEnv();
    case "stripe":
      return createStripeProviderFromEnv();
    case "paypal":
      return createPayPalProviderFromEnv();
    case "mock":
      return new MockPaymentProvider();
  }
}

/**
 * Get a payment provider by name. Callers in multi mode MUST pass the
 * name (the buyer's chosen method); single-mode callers can omit it and
 * get the PAYMENT_PROVIDER-configured one. In multi mode an omitted name
 * resolves to mock so nothing crashes on an unexpected call path (the
 * real money flows always pass a concrete name).
 */
export function getPaymentProvider(name?: PaymentMethodName): PaymentProvider {
  const resolved: PaymentMethodName =
    name ?? (env.PAYMENT_PROVIDER === "multi" ? "mock" : env.PAYMENT_PROVIDER);
  let provider = cache.get(resolved);
  if (!provider) {
    provider = build(resolved);
    cache.set(resolved, provider);
  }
  return provider;
}

/**
 * The payment methods a buyer can choose from at checkout.
 *
 *   • multi → the configured subset of [razorpay, paypal]. Both must be
 *     configured for PAYMENT_PROVIDER=multi to validate at boot, so this
 *     normally returns both; the credential re-check keeps it honest if
 *     that ever changes. Falls back to [mock] if neither is present.
 *   • single → just the one configured provider.
 *
 * Order matters — it sets the on-screen order, and PayPal leads as the
 * primary international option. The checkout's actual default selection is
 * destination-aware (PayPal for international, Razorpay for India) and is
 * resolved client-side in CheckoutView; the order here keeps the surface
 * consistent with that default.
 */
export function getEnabledPaymentMethods(): PaymentMethodName[] {
  if (env.PAYMENT_PROVIDER === "multi") {
    const methods: PaymentMethodName[] = [];
    if (env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET && env.NEXT_PUBLIC_PAYPAL_CLIENT_ID) {
      methods.push("paypal");
    }
    if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.NEXT_PUBLIC_RAZORPAY_KEY_ID) {
      methods.push("razorpay");
    }
    return methods.length > 0 ? methods : ["mock"];
  }
  return [env.PAYMENT_PROVIDER];
}

/**
 * Test-only: reset the cached providers so a fresh env can be picked up
 * between cases. Not used in production — caching is the desired runtime
 * behaviour there.
 */
export function _resetPaymentProviderForTests(): void {
  cache.clear();
}

/** Back-compat alias for the single-provider checkout page gate. Returns
 *  the lone configured provider's name (or "multi"). */
export function activePaymentProviderName(): PaymentMethodName | "multi" {
  return env.PAYMENT_PROVIDER === "multi" ? "multi" : env.PAYMENT_PROVIDER;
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
