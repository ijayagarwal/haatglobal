/**
 * Razorpay env-bound construction. Lives in its own module so razorpay.ts
 * stays test-friendly: importing the class + pure helpers there doesn't
 * pull @/lib/env (which fails to parse at jsdom-test-runtime where the
 * NEXT_PUBLIC_SUPABASE_URL etc. aren't set).
 *
 * Anything that needs a configured-from-env RazorpayProvider imports
 * from here. The factory in `lib/integrations/payment/index.ts` is the
 * only production caller; tests build RazorpayProvider directly with
 * explicit credentials.
 */

import { env } from "@/lib/env";
import { RazorpayProvider } from "./razorpay";

export function createRazorpayProviderFromEnv(): RazorpayProvider {
  const keyId = env.RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET;
  if (!keyId || !keySecret || !webhookSecret) {
    throw new Error(
      "RazorpayProvider requested but credentials are missing. Set PAYMENT_PROVIDER=razorpay only with all four RAZORPAY_* + NEXT_PUBLIC_RAZORPAY_KEY_ID env vars populated.",
    );
  }
  return new RazorpayProvider({ keyId, keySecret, webhookSecret });
}
