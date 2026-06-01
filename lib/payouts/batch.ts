/**
 * Daily payout batch orchestrator — Plan P4.C023.
 *
 * One pass through every seller with released-but-unpaid escrow holds:
 *
 *   1. Load all released holds where payout_id IS NULL, grouped by seller.
 *   2. For each seller:
 *      a. Skip + log if razorpayxFundAccountId is missing.
 *      b. Group their holds by source currency; compute the per-
 *         currency totals + the INR-equivalent of each via current FX.
 *      c. Sum to a single INR total. Skip if the seller's total is
 *         under MIN_PAYOUT_INR_PAISE (avoids sub-rupee payouts the
 *         provider would reject anyway).
 *      d. Insert a payouts row (status='scheduled') and tag every
 *         consumed hold with payout_id in the same transaction —
 *         the cron is then safe to re-run because the WHERE clause
 *         excludes already-tagged holds.
 *      e. Call the active PayoutProvider's createPayout with the
 *         payout's id as the idempotency key.
 *      f. Update the payouts row with providerPayoutId + status.
 *
 *   3. Webhook from RazorpayX flips status=paid + writes UTR when the
 *      bank settles. That path lives in /api/v1/webhooks/razorpayx.
 *
 * The function is pure-ish wrt provider — it consumes
 * `getPayoutProvider()` so mock-vs-real is purely env-driven.
 *
 * Idempotency rules:
 *   • A held-back hold (payout_id IS NULL) is the only thing the
 *     cron picks up. After step 2d's transaction commits, the same
 *     hold can't be re-picked.
 *   • Provider createPayout uses the payouts.id as its
 *     X-Payout-Idempotency header — RazorpayX won't double-pay even
 *     if the network blips mid-call.
 */

import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { escrowHolds, payouts, sellers } from "@/lib/db/schema";
import { HardcodedFxProvider } from "@/lib/fx/rates";
import type { Currency, FxRateSnapshot } from "@/lib/fx/types";
import { getPayoutProvider } from "@/lib/integrations/payouts";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import {
  foreignMinorToInrMinor,
  groupHoldsByCurrency,
  type HoldForBatching,
} from "@/lib/payouts/batch-pure";

/**
 * Don't bother creating payouts under ₹100 — the provider's per-payout
 * fee + the per-row overhead would eat the seller's earnings. Held
 * balances under the floor accumulate to the next batch.
 */
const MIN_PAYOUT_INR_PAISE = 100_00;

export type BatchSummary = {
  payoutsCreated: number;
  sellersSkippedNoFundAccount: number;
  sellersSkippedBelowFloor: number;
  totalInrPaiseScheduled: number;
};

export async function runPayoutBatch(): Promise<BatchSummary> {
  // 1. Read every (seller, hold) that's released-but-unpaid in one shot.
  //    Joining sellers lets us cull the missing-fund-account case
  //    without round-tripping.
  const candidates = await db
    .select({
      holdId: escrowHolds.id,
      holdAmountMinor: escrowHolds.amountMinor,
      holdCurrency: escrowHolds.currency,
      sellerId: escrowHolds.sellerId,
      fundAccountId: sellers.razorpayxFundAccountId,
    })
    .from(escrowHolds)
    .innerJoin(sellers, eq(sellers.id, escrowHolds.sellerId))
    .where(and(eq(escrowHolds.status, "released"), isNull(escrowHolds.payoutId)));

  // Group by seller in memory — a separate DB GROUP BY would round-
  // trip the per-hold rows anyway, and we need them for the payout
  // row's holdIds array.
  type Bucket = {
    sellerId: string;
    fundAccountId: string | null;
    holds: HoldForBatching[];
  };
  const bySeller = new Map<string, Bucket>();
  for (const row of candidates) {
    if (!row.sellerId) continue;
    const existing = bySeller.get(row.sellerId);
    const hold: HoldForBatching = {
      id: row.holdId,
      amountMinor: row.holdAmountMinor,
      currency: row.holdCurrency,
    };
    if (existing) {
      existing.holds.push(hold);
    } else {
      bySeller.set(row.sellerId, {
        sellerId: row.sellerId,
        fundAccountId: row.fundAccountId,
        holds: [hold],
      });
    }
  }

  if (bySeller.size === 0) {
    log.info({}, "payout batch: no unpaid released holds");
    return {
      payoutsCreated: 0,
      sellersSkippedNoFundAccount: 0,
      sellersSkippedBelowFloor: 0,
      totalInrPaiseScheduled: 0,
    };
  }

  // Snapshot FX once at the start of the batch — every seller in this
  // run gets the same rate, which keeps the run's FIRC PDFs internally
  // consistent + simplifies reconciliation.
  const fxSnapshot = await new HardcodedFxProvider().getRates();
  const provider = getPayoutProvider();

  const summary: BatchSummary = {
    payoutsCreated: 0,
    sellersSkippedNoFundAccount: 0,
    sellersSkippedBelowFloor: 0,
    totalInrPaiseScheduled: 0,
  };

  for (const bucket of bySeller.values()) {
    if (!bucket.fundAccountId) {
      summary.sellersSkippedNoFundAccount++;
      log.warn(
        { sellerId: bucket.sellerId, heldCount: bucket.holds.length },
        "payout batch: seller has no razorpayxFundAccountId — skipped",
      );
      continue;
    }

    // 2b. Per-currency totals + INR conversion.
    const grouped = groupHoldsByCurrency(bucket.holds);
    const sourceBreakdown = grouped.map((g) => ({
      currency: g.currency,
      amountMinor: g.amountMinor,
      // 1 INR-minor → N foreign-minor (lookup in snapshot). For the
      // payout row we record the inverse — INR per 1 foreign-minor —
      // because that's the rate the seller actually settles at.
      inrPerUnit: 1 / (fxSnapshot.ratesPerInrMinor[g.currency as Currency] ?? 1),
      inrMinor: foreignMinorToInrMinor(g.amountMinor, g.currency as Currency, fxSnapshot),
    }));
    const amountInrMinor = sourceBreakdown.reduce((sum, s) => sum + s.inrMinor, 0);

    if (amountInrMinor < MIN_PAYOUT_INR_PAISE) {
      summary.sellersSkippedBelowFloor++;
      log.info(
        { sellerId: bucket.sellerId, amountInrMinor },
        "payout batch: seller total below floor — skipped",
      );
      continue;
    }

    // 2d. Transactional insert + tag-holds. Keeps payout creation and
    //     hold consumption atomic so a crash between the two never
    //     orphans either side.
    const allHoldIds = bucket.holds.map((h) => h.id);
    let payoutId: string;
    try {
      payoutId = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(payouts)
          .values({
            sellerId: bucket.sellerId,
            amountInrMinor,
            sourceBreakdown,
            holdIds: allHoldIds,
            status: "scheduled",
            paymentProvider: provider.name,
          })
          .returning({ id: payouts.id });
        if (!created) throw new Error("payouts insert returned no row");
        // Tag the consumed holds atomically with this payout's id so
        // a future batch run can't pick them up again.
        await tx
          .update(escrowHolds)
          .set({ payoutId: created.id })
          .where(inArray(escrowHolds.id, allHoldIds));
        return created.id;
      });
    } catch (err) {
      captureException(err, {
        tags: { area: "payouts", phase: "transactional-insert" },
        extra: { sellerId: bucket.sellerId },
      });
      continue;
    }

    // 2e. Call provider. If this errors / returns !ok, the payouts row
    //     stays at status='scheduled' for an ops retry. We don't
    //     reverse the hold tagging — that would re-pick on the next
    //     batch + risk double-paying once the provider catches up.
    try {
      const result = await provider.createPayout({
        fundAccountId: bucket.fundAccountId,
        amountInrPaise: amountInrMinor,
        idempotencyKey: payoutId,
        narration: `haat earnings ${new Date().toISOString().slice(0, 10)}`,
      });
      if (!result.ok) {
        log.warn(
          { payoutId, sellerId: bucket.sellerId, reason: result.reason },
          "payout batch: provider rejected createPayout",
        );
        await db
          .update(payouts)
          .set({ status: "failed", failureReason: result.message, failedAt: new Date() })
          .where(eq(payouts.id, payoutId));
        continue;
      }
      await db
        .update(payouts)
        .set({
          providerPayoutId: result.providerPayoutId,
          status: "processing",
          submittedAt: new Date(),
        })
        .where(eq(payouts.id, payoutId));
    } catch (err) {
      captureException(err, {
        tags: { area: "payouts", phase: "provider-create" },
        extra: { payoutId },
      });
      // Leave payout row at status='scheduled' for ops to retry.
      continue;
    }

    summary.payoutsCreated++;
    summary.totalInrPaiseScheduled += amountInrMinor;
  }

  log.info(summary, "payout batch complete");
  return summary;
}

export function _testHelpers(snapshot: FxRateSnapshot) {
  return {
    foreignMinorToInrMinor: (m: number, c: Currency) => foreignMinorToInrMinor(m, c, snapshot),
  };
}
