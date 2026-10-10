/**
 * Escrow release — Plan P4.C017.
 *
 * Hourly cron (P4.C018) calls `releaseEligibleHolds()`. The function
 * finds every escrow_holds row where status='held' AND release_at IS
 * NOT NULL AND release_at <= now, then flips each to `released` +
 * stamps `released_at`. Single SQL UPDATE — no per-row round trip; the
 * RETURNING clause gives us the released rows for logging + the
 * payout-scheduling hook downstream (P4.C021-025).
 *
 * Idempotency: the WHERE clause is intrinsically idempotent. A second
 * invocation in the same minute finds zero matches because the first
 * flipped them out of `held`. Two crons firing concurrently can't
 * double-release because the row's status changes inside the same
 * transaction the row was selected by — Postgres serialises the
 * UPDATE; the loser's UPDATE sees `released` and skips.
 *
 * Pure split: the SQL predicate (`isReleaseEligible`) is exported so
 * unit tests can pin the eligibility logic without a DB seam. The
 * release function itself is thin glue over the DB call.
 */

import { and, eq, isNull, lte } from "drizzle-orm";
import { approveEarningsForReleasedHolds } from "@/lib/ambassadors/lifecycle";
import { db } from "@/lib/db/client";
import { escrowHolds } from "@/lib/db/schema";
import { summariseTotalsByCurrency } from "@/lib/escrow/release-summary";
import { log } from "@/lib/log";

// Re-export for callers that previously read it from here. The pure
// helper lives in release-summary.ts so unit tests can pull it without
// dragging the env validator into the test runtime.
export { summariseTotalsByCurrency } from "@/lib/escrow/release-summary";

export type ReleasedHold = {
  id: string;
  orderId: string;
  sellerId: string | null;
  amountMinor: number;
  currency: string;
};

/**
 * Flip every eligible escrow_hold to `released`. Returns the rows that
 * moved — used by the cron handler for logging + by downstream tests.
 *
 * `now` is a parameter (default: current wall-clock) so callers can
 * advance the clock in tests without monkeypatching Date.
 */
export async function releaseEligibleHolds(now: Date = new Date()): Promise<ReleasedHold[]> {
  const rows = await db
    .update(escrowHolds)
    .set({ status: "released", releasedAt: now })
    .where(
      and(
        eq(escrowHolds.status, "held"),
        lte(escrowHolds.releaseAt, now),
        // An admin-frozen hold (open dispute) waits until it's unfrozen.
        isNull(escrowHolds.frozenAt),
      ),
    )
    .returning({
      id: escrowHolds.id,
      orderId: escrowHolds.orderId,
      sellerId: escrowHolds.sellerId,
      amountMinor: escrowHolds.amountMinor,
      currency: escrowHolds.currency,
    });

  if (rows.length > 0) {
    log.info(
      {
        count: rows.length,
        totalsByCurrency: summariseTotalsByCurrency(rows),
      },
      "escrow release pass complete",
    );
    // Released = delivered and the buyer's window passed with no refund: the
    // ambassador earnings on those lines are now safe to pay. Every release
    // path goes through here, so the hook can't be forgotten by one of them.
    await approveEarningsForReleasedHolds(rows);
  }
  return rows;
}
