/**
 * Escrow release scheduling — Plan P4.C016.
 *
 * When a shipment hits `delivered`, the corresponding per-seller escrow
 * hold gets a `release_at` of `deliveredAt + 7d` (Build Spec §8.3 buyer
 * window). The release cron (P4.C018) flips eligible holds to "released"
 * once the wall-clock crosses that timestamp.
 *
 * Why the 7-day window: it's the spec's no-fault buyer cooling-off
 * period. The buyer can raise an issue in that window (P4.C056-060
 * Smart Returns); after it lapses, the funds are formally owed to the
 * seller and the next payout batch picks them up.
 *
 * Pure helper for the date math (escrowReleaseAt) is exported so unit
 * tests can pin the calculation without a DB seam.
 */

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { escrowHolds, sellers } from "@/lib/db/schema";
import { escrowReleaseAt } from "@/lib/escrow/release-window";
import { payoutWindowDays } from "@/lib/payouts/schedule";

// Re-export the pure helpers so existing callers keep working. Tests
// import directly from release-window to avoid pulling Drizzle + env
// into the jsdom test runtime.
export { ESCROW_RELEASE_WINDOW_DAYS, escrowReleaseAt } from "@/lib/escrow/release-window";

/**
 * Sets `release_at` on the escrow hold for the given order + seller
 * combination, if it's still `held` AND release_at isn't already set
 * (re-deliveries of the same shipment shouldn't bump the clock; the
 * first delivery is the buyer's reference point).
 *
 * Returns the number of rows updated — 0 means the hold wasn't found,
 * was already scheduled, or has already moved past `held`. Caller
 * decides what to log.
 *
 * Called from the logistics webhook handler when a shipment flips to
 * `delivered` (P4.C046-050 wires that path). Until then, this helper
 * is invokable from admin tooling for manual reconciliation.
 */
export async function scheduleEscrowReleaseOnDelivery(input: {
  orderId: string;
  sellerId: string;
  deliveredAt: Date;
}): Promise<number> {
  // Tier-aware payout window (P4.C071): new=T+10, verified=T+7,
  // trade=T+3. The faster tiers are an incentive baked into the
  // tier system itself. We look up the tier here so the release-at
  // timestamp is always honest at scheduling time.
  const [seller] = await db
    .select({ tier: sellers.tier })
    .from(sellers)
    .where(eq(sellers.id, input.sellerId))
    .limit(1);
  const windowDays = payoutWindowDays(seller?.tier);
  const releaseAt = escrowReleaseAt(input.deliveredAt, windowDays);
  // RETURNING the row id so we have a portable + driver-agnostic row
  // count. Drizzle's postgres-js driver doesn't expose `rowCount` on a
  // bare UPDATE — RETURNING gives us an array we can `.length`.
  const updated = await db
    .update(escrowHolds)
    .set({ releaseAt })
    .where(
      and(
        eq(escrowHolds.orderId, input.orderId),
        eq(escrowHolds.sellerId, input.sellerId),
        eq(escrowHolds.status, "held"),
        // First-delivery wins — the hold's existing release_at (if any)
        // is preserved. Re-runs of the same logistics webhook are
        // therefore idempotent.
        isNull(escrowHolds.releaseAt),
      ),
    )
    .returning({ id: escrowHolds.id });
  return updated.length;
}
