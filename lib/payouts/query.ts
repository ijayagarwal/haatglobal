/**
 * Server-only reads for the seller payouts page (Plan P4.C024). The
 * page renders three blocks:
 *   • Pending — released holds that haven't been paid out yet, grouped
 *     into "next batch will pay you N total" copy.
 *   • Processing — payouts that have left haat for RazorpayX but
 *     haven't settled to the seller's bank yet.
 *   • Paid — historical payouts with UTR + FIRC link.
 *
 * All money fields are returned in INR minor units (paise); the page
 * formats with the i18n helper.
 */

import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { escrowHolds, payouts } from "@/lib/db/schema";
import type { PayoutSourceBreakdown } from "@/lib/db/schema/payouts";
import { HardcodedFxProvider } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { foreignMinorToInrMinor, groupHoldsByCurrency } from "@/lib/payouts/batch-pure";

export type PayoutsView = {
  /** Released-but-unpaid funds. The next batch turns this into a payout. */
  pending: {
    totalInrPaise: number;
    breakdown: Array<{ currency: string; amountMinor: number; inrPaise: number }>;
    holdCount: number;
  };
  /** Scheduled + processing payouts the seller can watch land. */
  processing: Array<{
    id: string;
    amountInrPaise: number;
    submittedAt: Date | null;
    providerPayoutId: string | null;
  }>;
  /** Settled history with UTR + FIRC link. */
  paid: Array<{
    id: string;
    amountInrPaise: number;
    settledAt: Date | null;
    utr: string | null;
    fircUrl: string | null;
    sourceBreakdown: PayoutSourceBreakdown;
  }>;
};

export async function loadSellerPayoutsView(sellerId: string): Promise<PayoutsView> {
  const fx = await new HardcodedFxProvider().getRates();

  const [pendingHolds, payoutRows] = await Promise.all([
    db
      .select({
        id: escrowHolds.id,
        amountMinor: escrowHolds.amountMinor,
        currency: escrowHolds.currency,
      })
      .from(escrowHolds)
      .where(
        and(
          eq(escrowHolds.sellerId, sellerId),
          eq(escrowHolds.status, "released"),
          isNull(escrowHolds.payoutId),
        ),
      ),
    db
      .select({
        id: payouts.id,
        amountInrMinor: payouts.amountInrMinor,
        status: payouts.status,
        submittedAt: payouts.submittedAt,
        settledAt: payouts.settledAt,
        providerPayoutId: payouts.providerPayoutId,
        utr: payouts.utr,
        fircUrl: payouts.fircUrl,
        sourceBreakdown: payouts.sourceBreakdown,
      })
      .from(payouts)
      .where(eq(payouts.sellerId, sellerId))
      .orderBy(desc(payouts.scheduledAt)),
  ]);

  // Pending breakdown — what would the seller get if the cron fired now.
  const grouped = groupHoldsByCurrency(pendingHolds);
  const pendingBreakdown = grouped.map((g) => ({
    currency: g.currency,
    amountMinor: g.amountMinor,
    inrPaise: foreignMinorToInrMinor(g.amountMinor, g.currency as Currency, fx),
  }));
  const pendingTotal = pendingBreakdown.reduce((sum, b) => sum + b.inrPaise, 0);

  return {
    pending: {
      totalInrPaise: pendingTotal,
      breakdown: pendingBreakdown,
      holdCount: pendingHolds.length,
    },
    processing: payoutRows
      .filter((p) => p.status === "scheduled" || p.status === "processing")
      .map((p) => ({
        id: p.id,
        amountInrPaise: p.amountInrMinor,
        submittedAt: p.submittedAt,
        providerPayoutId: p.providerPayoutId,
      })),
    paid: payoutRows
      .filter((p) => p.status === "paid")
      .map((p) => ({
        id: p.id,
        amountInrPaise: p.amountInrMinor,
        settledAt: p.settledAt,
        utr: p.utr,
        fircUrl: p.fircUrl,
        sourceBreakdown: p.sourceBreakdown,
      })),
  };
}
