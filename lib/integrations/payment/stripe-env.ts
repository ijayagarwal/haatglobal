/**
 * Stripe env-bound construction. Same split pattern as Razorpay:
 * stripe.ts stays free of @/lib/env imports so tests can pull the
 * provider class + pure helpers without dragging the env validator
 * into the jsdom test runtime (CLAUDE.md HARD RULE).
 *
 * The factory in `lib/integrations/payment/index.ts` is the only
 * production caller; tests instantiate StripeProvider directly with
 * explicit credentials.
 */

import { env } from "@/lib/env";
import { StripeProvider } from "./stripe";

export function createStripeProviderFromEnv(): StripeProvider {
  const secretKey = env.STRIPE_SECRET_KEY;
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;
  if (!secretKey || !webhookSecret) {
    throw new Error(
      "StripeProvider requested but credentials are missing. Set PAYMENT_PROVIDER=stripe only with STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET + NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY populated.",
    );
  }
  return new StripeProvider({ secretKey, webhookSecret });
}
