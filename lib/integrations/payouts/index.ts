import { env } from "@/lib/env";
import { MockPayoutProvider } from "./mock";
import { createRazorpayXProviderFromEnv } from "./razorpayx-env";
import type { PayoutProvider } from "./types";

/**
 * Factory — returns the PayoutProvider chosen by env. Same singleton
 * pattern as the PaymentProvider factory; restart the process to pick
 * up a new PAYOUT_PROVIDER value.
 */

let singleton: PayoutProvider | null = null;

export function getPayoutProvider(): PayoutProvider {
  if (singleton) return singleton;
  switch (env.PAYOUT_PROVIDER) {
    case "razorpayx":
      singleton = createRazorpayXProviderFromEnv();
      break;
    case "mock":
      singleton = new MockPayoutProvider();
      break;
  }
  return singleton;
}

/** Test-only: drop the singleton so a new env can be picked up. */
export function _resetPayoutProviderForTests(): void {
  singleton = null;
}

export type {
  CreatePayoutInput,
  CreatePayoutResult,
  PayoutProvider,
  PayoutStatus,
  PayoutWebhookEvent,
  PayoutWebhookVerification,
} from "./types";
