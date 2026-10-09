/**
 * Payout ledger — pure. What one escrow hold is worth to its seller, in INR.
 *
 * Two eras of holds exist:
 *
 *   seller_price (current) — the hold carries `sellerPayoutInrMinor`, fixed
 *     at order time: the seller's own price × qty, plus logistics pass-through.
 *     That number is paid, exactly. No FX, no deduction.
 *
 *   legacy (orders before the seller-price model) — the buyer paid the
 *     seller's price with no margin on top, under the terms of the time: an
 *     8% commission on the goods (seller agreement, "a tier-dependent
 *     commission"). These settle as they were sold: the hold's buyer-currency
 *     amount converted to INR, less 8% of the goods value. The commission was
 *     never actually deducted before (the payout batch didn't apply it) —
 *     this is the first time legacy holds settle correctly, and it is shown
 *     to the seller line by line.
 */

import type { Currency, FxRateSnapshot } from "@/lib/fx/types";
import { commissionMinor } from "@/lib/seller/commission";
import { foreignMinorToInrMinor } from "./batch-pure";

/** Commission in force for orders placed before the seller-price model. */
export const LEGACY_COMMISSION_BPS = 800;

export type HoldForLedger = {
  pricingModel: string | null;
  sellerPayoutInrMinor: number | null;
  /** Buyer-currency amount held (legacy settlement reads this). */
  amountMinor: number;
  /** Partial refunds already returned to the buyer from this hold. */
  refundedMinor?: number;
  currency: string;
  /** Σ unit price × qty for this seller's lines on the order, INR paise.
   *  Only read for legacy holds (the commission base). */
  legacyGoodsInrMinor: number;
};

export type HoldPayout = {
  model: "seller_price" | "legacy";
  /** What the seller receives for this hold, INR paise. */
  payoutInrMinor: number;
  /** haat's commission deducted (legacy holds only), INR paise. */
  commissionInrMinor: number;
};

/**
 * Share of a hold the buyer kept, 0..1. A partial refund (one line of a
 * bundle, a goodwill "keep it" refund) reduces what the seller is paid by
 * the same proportion — the seller is paid for what the buyer kept.
 */
export function keptShare(hold: { amountMinor: number; refundedMinor?: number }): number {
  if (hold.amountMinor <= 0) return 0;
  const refunded = Math.min(Math.max(0, hold.refundedMinor ?? 0), hold.amountMinor);
  return (hold.amountMinor - refunded) / hold.amountMinor;
}

export function holdPayout(hold: HoldForLedger, fx: FxRateSnapshot): HoldPayout {
  const kept = keptShare(hold);
  if (hold.pricingModel === "seller_price" && hold.sellerPayoutInrMinor !== null) {
    return {
      model: "seller_price",
      payoutInrMinor: Math.max(0, Math.floor(hold.sellerPayoutInrMinor * kept)),
      commissionInrMinor: 0,
    };
  }
  const gross = foreignMinorToInrMinor(
    hold.amountMinor - Math.min(hold.refundedMinor ?? 0, hold.amountMinor),
    hold.currency as Currency,
    fx,
  );
  const commission = commissionMinor(
    Math.max(0, Math.floor(hold.legacyGoodsInrMinor * kept)),
    LEGACY_COMMISSION_BPS,
  );
  return {
    model: "legacy",
    payoutInrMinor: Math.max(0, gross - commission),
    commissionInrMinor: commission,
  };
}

/** Sum a seller's holds into one payout figure. */
export function sumPayouts(payouts: HoldPayout[]): {
  payoutInrMinor: number;
  commissionInrMinor: number;
} {
  return payouts.reduce(
    (acc, p) => ({
      payoutInrMinor: acc.payoutInrMinor + p.payoutInrMinor,
      commissionInrMinor: acc.commissionInrMinor + p.commissionInrMinor,
    }),
    { payoutInrMinor: 0, commissionInrMinor: 0 },
  );
}

/**
 * Where a hold sits in the seller's money pipeline, for dashboards.
 *   in_transit   — paid, not yet delivered (no release date)
 *   in_window    — delivered; buyer's return window still open
 *   ready        — released, not yet in a payout
 *   frozen       — admin froze it (dispute)
 *   paid_out     — attached to a payout
 *   refunded     — went back to the buyer
 */
export type HoldStage = "in_transit" | "in_window" | "ready" | "frozen" | "paid_out" | "refunded";

export function holdStage(hold: {
  status: "held" | "released" | "refunded";
  releaseAt: Date | null;
  payoutId: string | null;
  frozenAt: Date | null;
}): HoldStage {
  if (hold.status === "refunded") return "refunded";
  if (hold.payoutId) return "paid_out";
  if (hold.frozenAt) return "frozen";
  if (hold.status === "released") return "ready";
  return hold.releaseAt ? "in_window" : "in_transit";
}
