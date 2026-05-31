/**
 * PayPal env-bound construction. Same split pattern as Razorpay and
 * Stripe: paypal.ts stays free of @/lib/env imports so unit tests can
 * pull the provider class + pure helpers without dragging the env
 * validator into the jsdom test runtime (CLAUDE.md HARD RULE).
 */

import { env } from "@/lib/env";
import { PayPalProvider } from "./paypal";

export function createPayPalProviderFromEnv(): PayPalProvider {
  const clientId = env.PAYPAL_CLIENT_ID;
  const clientSecret = env.PAYPAL_CLIENT_SECRET;
  const webhookId = env.PAYPAL_WEBHOOK_ID;
  if (!clientId || !clientSecret || !webhookId) {
    throw new Error(
      "PayPalProvider requested but credentials are missing. Set PAYMENT_PROVIDER=paypal only with PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET + PAYPAL_WEBHOOK_ID + NEXT_PUBLIC_PAYPAL_CLIENT_ID populated.",
    );
  }
  return new PayPalProvider({
    clientId,
    clientSecret,
    webhookId,
    env: env.PAYPAL_ENV,
  });
}
