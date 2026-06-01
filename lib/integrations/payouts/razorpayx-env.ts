/**
 * RazorpayX env-bound construction. Lives separately so razorpayx.ts
 * stays test-friendly (CLAUDE.md HARD RULE: pure modules import-free
 * of @/lib/env).
 */

import { env } from "@/lib/env";
import { RazorpayXPayoutProvider } from "./razorpayx";

export function createRazorpayXProviderFromEnv(): RazorpayXPayoutProvider {
  const accountNumber = env.RAZORPAYX_ACCOUNT_NUMBER;
  const keyId = env.RAZORPAYX_KEY_ID;
  const keySecret = env.RAZORPAYX_KEY_SECRET;
  const webhookSecret = env.RAZORPAYX_WEBHOOK_SECRET;
  if (!accountNumber || !keyId || !keySecret || !webhookSecret) {
    throw new Error(
      "RazorpayXPayoutProvider requested but credentials are missing. Set PAYOUT_PROVIDER=razorpayx only with all four RAZORPAYX_* env vars populated.",
    );
  }
  return new RazorpayXPayoutProvider({ accountNumber, keyId, keySecret, webhookSecret });
}
