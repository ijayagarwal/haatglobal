/**
 * Tier-aware payout schedule — Plan P4.C071, Build Spec §10.
 *
 * Each seller tier earns a faster payout cycle:
 *
 *   • New       → T+10 days from delivery
 *   • Verified  → T+7 days
 *   • Trade     → T+3 days
 *
 * The 7-day default in lib/escrow/release-window.ts was MVP-shaped to
 * "buyer cooling-off window." This module reads the seller's tier
 * (the source of truth on sellers.tier) and returns the correct
 * window in days. The release-schedule helper passes it through to
 * escrowReleaseAt.
 *
 * Pure module so unit tests can pin the table without a DB seam.
 */

import type { SellerTier } from "@/lib/seller/tier";

export const PAYOUT_WINDOW_DAYS_BY_TIER: Record<SellerTier, number> = {
  new: 10,
  verified: 7,
  trade: 3,
};

/**
 * Lookup the post-delivery window in days for a tier. Falls back to
 * `new` (the slowest, safest) for any unrecognised tier — never grant
 * a faster payout than the seller has earned.
 */
export function payoutWindowDays(tier: SellerTier | null | undefined): number {
  if (!tier) return PAYOUT_WINDOW_DAYS_BY_TIER.new;
  return PAYOUT_WINDOW_DAYS_BY_TIER[tier] ?? PAYOUT_WINDOW_DAYS_BY_TIER.new;
}

/**
 * Human-readable cycle label for the seller's dashboard ("T+7 days").
 */
export function payoutCycleLabel(tier: SellerTier | null | undefined): string {
  return `T+${payoutWindowDays(tier)} days`;
}
