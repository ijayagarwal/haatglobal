/**
 * Smart Returns auto-router — Plan P4.C058.
 *
 * Pure decision function: given the line value + the buyer's reason,
 * pick the tier + the resolution the system should pursue. Build
 * Spec §8.3:
 *
 *   • Tier 1 (<$50 equiv)   — Keep-It-Refund. Auto-approved. Refund
 *                             issued within 3 business days. No
 *                             return shipment (it costs more to ship
 *                             back than the item is worth).
 *   • Tier 2 ($50-$500)     — Partial refund offer OR return-to-hub.
 *                             For damaged_in_transit + wrong_item +
 *                             never_arrived we still auto-approve a
 *                             full keep-it because the loss isn't on
 *                             the buyer; for not_as_described +
 *                             other, the offer is a partial refund
 *                             (60% of line value) that the seller
 *                             can accept or contest.
 *   • Tier 3 ($500+)        — Full return with seller-paid shipping
 *                             for genuine defects (damaged / wrong /
 *                             never_arrived). For not_as_described +
 *                             other, the partial-refund route still
 *                             applies — high-value soft disputes go
 *                             to the dispute queue, not auto-refund.
 *
 * Buyer-currency cutoffs are in USD-equivalent — we convert via the
 * stored FX snapshot at order time so the same item refunds the
 * same way regardless of which currency the buyer paid in.
 *
 * The function returns the resolution + a partial refund percentage
 * (1.0 for full, 0.6 for partial) the caller applies to the line
 * amount to compute the refund.
 */

import type { RefundReason } from "./types";

export type RefundTier = "keep_it" | "partial_or_return" | "full_return";

export type RefundResolution =
  | "keep_it_refund" // full refund, no return
  | "partial_refund" // partial refund, no return
  | "full_refund_return"; // full refund + buyer returns the item

export type RoutingDecision = {
  tier: RefundTier;
  resolution: RefundResolution;
  /** Multiplier applied to the line amount to get the refund. */
  refundFraction: number;
  /** Whether the resolution is auto-approved (skips seller review). */
  autoApprove: boolean;
};

const KEEP_IT_CEILING_USD_MINOR = 50_00;
const PARTIAL_OR_RETURN_CEILING_USD_MINOR = 500_00;
/**
 * Partial-refund fraction for not-as-described / other disputes in
 * the $50-$500 tier. Anchored on the eBay/Amazon "best-offer split"
 * convention; the seller can contest in the dispute flow if they
 * disagree.
 */
const PARTIAL_REFUND_FRACTION = 0.6;

/** Reasons where the loss isn't on the buyer — auto-approve a full
 *  refund regardless of tier (the system absorbs return-shipping
 *  cost when the dollar value justifies it). */
const NO_FAULT_REASONS: ReadonlySet<RefundReason> = new Set([
  "damaged_in_transit",
  "wrong_item",
  "never_arrived",
]);

export function routeRefund(input: {
  /** USD-equivalent of the affected line, minor units. */
  lineUsdEquivalentMinor: number;
  reason: RefundReason;
}): RoutingDecision {
  const v = input.lineUsdEquivalentMinor;
  const noFault = NO_FAULT_REASONS.has(input.reason);

  // Tier 1: <$50 equivalent → Keep-It-Refund regardless of reason.
  if (v < KEEP_IT_CEILING_USD_MINOR) {
    return {
      tier: "keep_it",
      resolution: "keep_it_refund",
      refundFraction: 1,
      autoApprove: true,
    };
  }

  // Tier 2: $50-$500.
  if (v < PARTIAL_OR_RETURN_CEILING_USD_MINOR) {
    if (noFault) {
      // Buyer didn't cause the issue — auto-approve full keep-it.
      // Cheaper than a return shipment + better buyer experience.
      return {
        tier: "partial_or_return",
        resolution: "keep_it_refund",
        refundFraction: 1,
        autoApprove: true,
      };
    }
    // Soft dispute — offer a partial refund. Seller can accept or
    // contest, but the buyer isn't held up.
    return {
      tier: "partial_or_return",
      resolution: "partial_refund",
      refundFraction: PARTIAL_REFUND_FRACTION,
      autoApprove: true,
    };
  }

  // Tier 3: $500+. Genuine defects route through full-return-with-
  // seller-paid-shipping. Soft disputes still partial; admin queue
  // catches the rest.
  if (noFault) {
    return {
      tier: "full_return",
      resolution: "full_refund_return",
      refundFraction: 1,
      autoApprove: false, // ops eyeballs $500+ returns before sending labels
    };
  }
  return {
    tier: "full_return",
    resolution: "partial_refund",
    refundFraction: PARTIAL_REFUND_FRACTION,
    autoApprove: false,
  };
}

/**
 * Apply the routing decision's fraction to a buyer-currency amount,
 * floored to the nearest minor unit (we never round up a refund).
 */
export function refundedAmountMinor(lineAmountMinor: number, decision: RoutingDecision): number {
  return Math.floor(lineAmountMinor * decision.refundFraction);
}
