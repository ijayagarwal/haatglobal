import "server-only";

/**
 * verifyPaymentForOrder — ask the PSP whether the money really arrived.
 *
 * createOrder calls this with the intent id the browser handed back and the
 * total the SERVER computed for the cart. Nothing about the browser's claim
 * is trusted: the provider is queried directly and lib/checkout/
 * payment-assessment.ts applies the rule (captured, right currency, at least
 * the total).
 *
 * The mock rail never moves money, so it is only accepted on a deployment
 * that runs on the mock (PAYMENT_PROVIDER=mock). On any deployment with a
 * real provider configured, an order claiming "mock" is refused outright —
 * before this guard, that claim was always allowed and booked a paid order
 * for free.
 */

import { env } from "@/lib/env";
import { getEnabledPaymentMethods, getPaymentProvider } from "@/lib/integrations/payment";
import type { RetrievedPayment } from "@/lib/integrations/payment/types";
import { assessPayment, type PaymentAssessment } from "./payment-assessment";

export type PaymentRail = "mock" | "razorpay" | "stripe" | "paypal";

/** True when this deployment's checkout runs on the mock rail. */
export function mockPaymentsAllowed(): boolean {
  return env.PAYMENT_PROVIDER === "mock";
}

export async function verifyPaymentForOrder(input: {
  rail: PaymentRail;
  intentId: string;
  expectedMinor: number;
  currency: string;
}): Promise<PaymentAssessment> {
  if (input.rail === "mock") {
    if (!mockPaymentsAllowed()) {
      return {
        ok: false,
        reason: "not_paid",
        message: "Test payments aren't accepted on this deployment.",
      };
    }
    return { ok: true, paidMinor: input.expectedMinor, overpaidMinor: 0 };
  }

  if (!getEnabledPaymentMethods().includes(input.rail)) {
    return {
      ok: false,
      reason: "not_paid",
      message: `${input.rail} isn't an active payment method on this deployment.`,
    };
  }

  const provider = getPaymentProvider(input.rail);
  if (!provider.retrievePayment) {
    return {
      ok: false,
      reason: "lookup_failed",
      message: `${input.rail} can't confirm payments server-side.`,
    };
  }

  // One retry on a transport-level failure: the buyer has just paid, and a
  // single network blip shouldn't be the reason their order isn't booked.
  let retrieved: RetrievedPayment;
  try {
    retrieved = await provider.retrievePayment(input.intentId);
    if (!retrieved.ok && retrieved.reason === "provider_error") {
      retrieved = await provider.retrievePayment(input.intentId);
    }
  } catch (err) {
    retrieved = {
      ok: false,
      reason: "provider_error",
      message: err instanceof Error ? err.message : "Payment lookup failed.",
    };
  }

  return assessPayment(retrieved, { amountMinor: input.expectedMinor, currency: input.currency });
}
