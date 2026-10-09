/**
 * Escrow refund — Plan P4.C019.
 *
 * `refundEscrowHold(holdId, reason)` walks the path:
 *
 *   1. Read the hold (with its order's paymentIntentId).
 *   2. Call the active provider's `refundIntent` with that intent id.
 *   3. On provider success, transactionally flip the hold to `refunded`
 *      + stamp `refunded_at`.
 *   4. On provider not_supported (PayPal at MVP) return a typed error
 *      the caller surfaces — the hold stays `held` so admin can
 *      manually reconcile via the PayPal dashboard then mark refunded
 *      via the admin tool (P6.C006).
 *
 * The full buyer-facing refund UX (auto Keep-It-Refund, dispute, photo
 * upload) ships in P4.C056-060. This function is the small, durable
 * primitive every flow there will reach for — including the
 * cron-driven release path when a refund_request supersedes it.
 *
 * Returns a typed union; the caller decides what to render.
 */

import { eq, sql } from "drizzle-orm";
import { reverseEarnings } from "@/lib/ambassadors/lifecycle";
import { db } from "@/lib/db/client";
import { escrowHolds, orders } from "@/lib/db/schema";
import { getPaymentProvider } from "@/lib/integrations/payment";
import type { RefundIntentInput, RefundIntentResult } from "@/lib/integrations/payment/types";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export type RefundEscrowResult =
  | { ok: true; refundId: string; refundedMinor: number }
  | {
      ok: false;
      reason:
        | "hold_not_found"
        | "already_refunded"
        | "already_released"
        | "provider_unsupported"
        | "provider_error";
      message: string;
    };

export async function refundEscrowHold(input: {
  holdId: string;
  reason?: RefundIntentInput["reason"];
  /** Partial refund (minor units); omit for full refund. */
  amountMinor?: number;
}): Promise<RefundEscrowResult> {
  // 1. Read hold + its order's paymentIntentId.
  const [row] = await db
    .select({
      holdId: escrowHolds.id,
      status: escrowHolds.status,
      orderId: escrowHolds.orderId,
      paymentIntentId: orders.paymentIntentId,
      paymentProvider: orders.paymentProvider,
      currency: escrowHolds.currency,
      holdAmount: escrowHolds.amountMinor,
      alreadyRefunded: escrowHolds.refundedMinor,
      sellerId: escrowHolds.sellerId,
    })
    .from(escrowHolds)
    .innerJoin(orders, eq(orders.id, escrowHolds.orderId))
    .where(eq(escrowHolds.id, input.holdId))
    .limit(1);

  if (!row) {
    return { ok: false, reason: "hold_not_found", message: "No escrow hold with that id." };
  }
  if (row.status === "refunded") {
    return {
      ok: false,
      reason: "already_refunded",
      message: "This escrow hold has already been refunded.",
    };
  }
  if (row.status === "released") {
    // Released funds are formally owed to the seller — refunds at that
    // point are a different flow (claw-back against payout) outside the
    // scope of this stretch. The dispute flow (P4.C061-065) handles it.
    return {
      ok: false,
      reason: "already_released",
      message:
        "This escrow hold has already been released to the seller. Open a dispute via the admin queue.",
    };
  }

  // Partial vs full. What's still held is the hold minus earlier partial
  // refunds; a request for that much (or no amount) is a full refund.
  const remaining = Math.max(0, row.holdAmount - (row.alreadyRefunded ?? 0));
  if (remaining === 0) {
    return {
      ok: false,
      reason: "already_refunded",
      message: "Everything held for this bundle has already been refunded.",
    };
  }
  const requested =
    input.amountMinor === undefined
      ? remaining
      : Math.min(Math.max(1, input.amountMinor), remaining);
  const isFull = requested >= remaining;

  // 2. Call provider refund — routed to the SAME provider the order was
  // paid with (critical in multi mode; a refund must hit the gateway that
  // holds the charge). The column is free text; coerce known names.
  const paidWith = row.paymentProvider;
  const providerName =
    paidWith === "razorpay" || paidWith === "stripe" || paidWith === "paypal" || paidWith === "mock"
      ? paidWith
      : undefined;
  const provider = getPaymentProvider(providerName);
  let result: RefundIntentResult;
  if (!provider.refundIntent) {
    return {
      ok: false,
      reason: "provider_unsupported",
      message: `${provider.name} refunds aren't wired yet.`,
    };
  }
  try {
    result = await provider.refundIntent({
      intentId: row.paymentIntentId,
      // Always explicit: the PSP charge covers the WHOLE order (every
      // seller's bundle), so "refund everything" at the provider would
      // refund other sellers' goods too. We refund exactly this hold's part.
      amountMinor: requested,
      reason: input.reason,
    });
  } catch (err) {
    captureException(err, { tags: { area: "escrow", action: "refundEscrowHold" } });
    return {
      ok: false,
      reason: "provider_error",
      message: "Couldn't reach the payment provider. Try again in a moment.",
    };
  }
  if (!result.ok) {
    if (result.reason === "not_supported") {
      return {
        ok: false,
        reason: "provider_unsupported",
        message: result.message,
      };
    }
    if (result.reason === "already_refunded") {
      // Provider says it's already refunded but our DB doesn't — flip
      // it anyway to keep state honest, then surface success.
      await db
        .update(escrowHolds)
        .set({ status: "refunded", refundedAt: new Date(), refundedMinor: row.holdAmount })
        .where(eq(escrowHolds.id, row.holdId));
      void reverseEarnings({
        orderId: row.orderId,
        sellerId: row.sellerId,
        reason: "order refunded",
      });
      log.warn(
        { holdId: row.holdId },
        "escrow refund: provider says already-refunded; reconciling local state",
      );
      return {
        ok: true,
        refundId: `reconciled_${row.holdId}`,
        refundedMinor: row.holdAmount,
      };
    }
    return {
      ok: false,
      reason: "provider_error",
      message: result.message,
    };
  }

  // 3. Provider returned ok → record it. A full refund closes the hold; a
  //    partial one accumulates and leaves the hold live, so the seller is
  //    still paid for what the buyer kept (lib/payouts/ledger-pure.ts).
  const refundedNow = Math.min(result.refundedMinor || requested, remaining);
  if (isFull) {
    await db
      .update(escrowHolds)
      .set({ status: "refunded", refundedAt: new Date(), refundedMinor: row.holdAmount })
      .where(eq(escrowHolds.id, row.holdId));
    // Nothing left to earn on: unpaid ambassador earnings on this bundle go.
    void reverseEarnings({
      orderId: row.orderId,
      sellerId: row.sellerId,
      reason: "order refunded",
    });
  } else {
    await db
      .update(escrowHolds)
      .set({ refundedMinor: sql`${escrowHolds.refundedMinor} + ${refundedNow}` })
      .where(eq(escrowHolds.id, row.holdId));
  }
  log.info(
    {
      holdId: row.holdId,
      orderId: row.orderId,
      refundId: result.refundId,
      refundedMinor: result.refundedMinor,
      currency: row.currency,
      full: isFull,
    },
    isFull
      ? "escrow refund: provider ok + hold refunded"
      : "escrow refund: partial refund recorded",
  );
  return { ok: true, refundId: result.refundId, refundedMinor: result.refundedMinor };
}
