/**
 * Payment assessment — pure. Decides whether what a PSP says it collected
 * is enough to book an order as paid.
 *
 * Why this exists: the checkout is two server calls — open a payment with the
 * PSP, then create the order. createOrder used to take the intent id on the
 * browser's word and write a `paid` order without asking the PSP anything, so
 * a crafted request with a made-up id (or the id of a one-rupee payment)
 * produced a real, paid-looking order that sellers would ship. The PSP's own
 * record of the intent is the only proof that money moved; this module is the
 * rule applied to that record.
 *
 * The rule:
 *   • the PSP must say the money is CAPTURED (`paid`),
 *   • in the currency the order is denominated in,
 *   • for at least the amount the server computed for the cart.
 * Paying more than the total is accepted (the cart got cheaper between pay
 * and book — the buyer is owed the difference, which ops can refund); paying
 * less never is.
 */

import type { RetrievedPayment } from "@/lib/integrations/payment/types";

export type PaymentAssessment =
  | { ok: true; paidMinor: number; overpaidMinor: number }
  | {
      ok: false;
      reason: "lookup_failed" | "not_found" | "not_paid" | "currency_mismatch" | "underpaid";
      message: string;
    };

export function assessPayment(
  retrieved: RetrievedPayment,
  expected: { amountMinor: number; currency: string },
): PaymentAssessment {
  if (!retrieved.ok) {
    return {
      ok: false,
      reason: retrieved.reason === "not_found" ? "not_found" : "lookup_failed",
      message: retrieved.message,
    };
  }
  if (!retrieved.paid) {
    return {
      ok: false,
      reason: "not_paid",
      message: `The payment provider reports this payment as "${retrieved.status}", not captured.`,
    };
  }
  if (retrieved.currency.toUpperCase() !== expected.currency.toUpperCase()) {
    return {
      ok: false,
      reason: "currency_mismatch",
      message: `Paid in ${retrieved.currency}, but the order is in ${expected.currency}.`,
    };
  }
  if (retrieved.amountMinor < expected.amountMinor) {
    return {
      ok: false,
      reason: "underpaid",
      message: `Paid ${retrieved.amountMinor} but the order totals ${expected.amountMinor} (minor units).`,
    };
  }
  return {
    ok: true,
    paidMinor: retrieved.amountMinor,
    overpaidMinor: retrieved.amountMinor - expected.amountMinor,
  };
}
