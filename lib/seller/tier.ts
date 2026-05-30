/**
 * Seller tier rules (Spec §10).
 *
 *   New       → just registered. Default tier; all sellers start here.
 *   Verified  → 5+ successful orders + identity (Aadhaar OR PAN) +
 *               at least one of GST or IEC on file. Faster payouts, the
 *               sage "haat verified" badge.
 *   Trade     → 25+ successful orders + 4.5+ avg rating + both GST and IEC
 *               on file. RFQ matching (Phase 5), the indigo badge.
 *
 * `computeTier` is pure: same sellers row, same answer. Call it on every
 * relevant write (signup step save, order delivered, review submitted,
 * refund resolved) and persist the result. The function never demotes
 * silently — demotion has its own flow with a 7-day warning window
 * (P5.C013); callers compare to the previous tier and decide.
 *
 * At signup completion most sellers land at "New" because totalOrders=0.
 * That's the point: the tier system rewards behaviour, not paperwork.
 */

import type { Seller } from "@/lib/db/schema";

export type SellerTier = "new" | "verified" | "trade";

const VERIFIED_MIN_ORDERS = 5;
const TRADE_MIN_ORDERS = 25;
const TRADE_MIN_RATING = 4.5;

export function computeTier(seller: Seller): SellerTier {
  const identityVerified = seller.aadhaarVerified || seller.panVerified;
  const hasExportLicence = seller.gstVerified || seller.iecVerified;

  if (
    seller.totalOrders >= TRADE_MIN_ORDERS &&
    (seller.avgRating ?? 0) >= TRADE_MIN_RATING &&
    seller.gstVerified &&
    seller.iecVerified
  ) {
    return "trade";
  }

  if (seller.totalOrders >= VERIFIED_MIN_ORDERS && identityVerified && hasExportLicence) {
    return "verified";
  }

  return "new";
}

/**
 * Why is the seller still where they are — what's the *one* next thing
 * that would lift them? Returned as a plain English sentence we can render
 * on the dashboard + completion banner. Surfaces the most impactful
 * missing item first.
 */
export function nextTierHint(seller: Seller): { goal: SellerTier; sentence: string } | null {
  const tier = computeTier(seller);

  if (tier === "trade") return null;

  if (tier === "verified") {
    const need: string[] = [];
    if (seller.totalOrders < TRADE_MIN_ORDERS) {
      need.push(`${TRADE_MIN_ORDERS - seller.totalOrders} more successful orders`);
    }
    if ((seller.avgRating ?? 0) < TRADE_MIN_RATING) {
      need.push(`a ${TRADE_MIN_RATING}+ average rating`);
    }
    if (!seller.gstVerified) need.push("GSTIN on file");
    if (!seller.iecVerified) need.push("IEC on file");
    return {
      goal: "trade",
      sentence: `Trade unlocks at: ${formatList(need)}.`,
    };
  }

  // tier === "new"
  const need: string[] = [];
  if (seller.totalOrders < VERIFIED_MIN_ORDERS) {
    need.push(`${VERIFIED_MIN_ORDERS - seller.totalOrders} successful orders`);
  }
  if (!(seller.aadhaarVerified || seller.panVerified)) need.push("identity verification");
  if (!(seller.gstVerified || seller.iecVerified)) need.push("GSTIN or IEC on file");
  return {
    goal: "verified",
    sentence: `haat verified unlocks at: ${formatList(need)}.`,
  };
}

function formatList(items: string[]): string {
  if (items.length === 0)
    return "you're already there — give it a moment for the system to catch up";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} + ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

export const TIER_LABELS: Record<SellerTier, string> = {
  new: "New",
  verified: "haat verified",
  trade: "Trade",
};

// ---------------------------------------------------------------------------
// Tier evaluation
// ---------------------------------------------------------------------------

/**
 * What changed? The pure decision wrapped around `computeTier`. Callers
 * compare `previous` to `next` and decide what to do — persist + email
 * (promotions), schedule a 7-day warning (demotions, P5.C013), or do
 * nothing (steady state).
 */
export type TierEvaluation = {
  previous: SellerTier;
  next: SellerTier;
  changed: boolean;
  promoted: boolean;
  demoted: boolean;
};

const TIER_RANK: Record<SellerTier, number> = {
  new: 0,
  verified: 1,
  trade: 2,
};

export function evaluateTier(seller: Seller): TierEvaluation {
  const previous = seller.tier;
  const next = computeTier(seller);
  const changed = previous !== next;
  return {
    previous,
    next,
    changed,
    promoted: changed && TIER_RANK[next] > TIER_RANK[previous],
    demoted: changed && TIER_RANK[next] < TIER_RANK[previous],
  };
}
