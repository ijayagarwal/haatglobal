import "server-only";

/**
 * Payout ledger reads — server-only. One place that turns escrow holds into
 * "what is this seller owed, and when", for the seller's payouts page, the
 * admin payouts console, and the payout run itself. All three read the same
 * numbers, so a seller is never shown one figure and paid another.
 */

import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { escrowHolds, orders } from "@/lib/db/schema";
import { HardcodedFxProvider } from "@/lib/fx/rates";
import type { FxRateSnapshot } from "@/lib/fx/types";
import { type HoldPayout, type HoldStage, holdPayout, holdStage } from "./ledger-pure";

export type LedgerHold = {
  id: string;
  orderId: string;
  orderNumber: string;
  placedAt: Date;
  sellerId: string;
  status: "held" | "released" | "refunded";
  stage: HoldStage;
  releaseAt: Date | null;
  releasedAt: Date | null;
  frozenAt: Date | null;
  frozenReason: string | null;
  payoutId: string | null;
  /** Buyer-currency amount the buyer paid for this bundle. */
  amountMinor: number;
  /** Refunded back to the buyer so far (partial refunds). */
  refundedMinor: number;
  currency: string;
  /** INR settlement breakdown (null on legacy holds). */
  goodsSellerInrMinor: number | null;
  shippingInrMinor: number | null;
  dutyInrMinor: number | null;
  taxInrMinor: number | null;
  payout: HoldPayout;
};

// Σ list price × qty for this hold's seller on this order — the legacy
// commission base. A correlated subquery keeps it one round trip.
const legacyGoodsSql = sql<number>`(
  SELECT COALESCE(SUM(oi.unit_price_inr_minor * oi.qty), 0)::bigint
    FROM order_items oi
   WHERE oi.order_id = ${escrowHolds.orderId}
     AND oi.seller_id = ${escrowHolds.sellerId}
)`;

async function fxSnapshot(): Promise<FxRateSnapshot> {
  return new HardcodedFxProvider().getRates();
}

export async function loadLedgerHolds(filter: {
  sellerId?: string;
  sellerIds?: string[];
  holdIds?: string[];
  orderId?: string;
  /** Only holds not yet in a payout and not refunded. */
  unpaidOnly?: boolean;
  limit?: number;
}): Promise<LedgerHold[]> {
  const conditions: SQL[] = [];
  if (filter.sellerId) conditions.push(eq(escrowHolds.sellerId, filter.sellerId));
  if (filter.sellerIds?.length) conditions.push(inArray(escrowHolds.sellerId, filter.sellerIds));
  if (filter.holdIds?.length) conditions.push(inArray(escrowHolds.id, filter.holdIds));
  if (filter.orderId) conditions.push(eq(escrowHolds.orderId, filter.orderId));
  if (filter.unpaidOnly) {
    conditions.push(isNull(escrowHolds.payoutId));
    conditions.push(sql`${escrowHolds.status} <> 'refunded'`);
  }

  const [rows, fx] = await Promise.all([
    db
      .select({
        id: escrowHolds.id,
        orderId: escrowHolds.orderId,
        orderNumber: orders.orderNumber,
        placedAt: orders.placedAt,
        orderStatus: orders.status,
        sellerId: escrowHolds.sellerId,
        status: escrowHolds.status,
        releaseAt: escrowHolds.releaseAt,
        releasedAt: escrowHolds.releasedAt,
        frozenAt: escrowHolds.frozenAt,
        frozenReason: escrowHolds.frozenReason,
        payoutId: escrowHolds.payoutId,
        amountMinor: escrowHolds.amountMinor,
        refundedMinor: escrowHolds.refundedMinor,
        currency: escrowHolds.currency,
        pricingModel: escrowHolds.pricingModel,
        sellerPayoutInrMinor: escrowHolds.sellerPayoutInrMinor,
        goodsSellerInrMinor: escrowHolds.goodsSellerInrMinor,
        shippingInrMinor: escrowHolds.shippingInrMinor,
        dutyInrMinor: escrowHolds.dutyInrMinor,
        taxInrMinor: escrowHolds.taxInrMinor,
        legacyGoodsInrMinor: legacyGoodsSql,
      })
      .from(escrowHolds)
      .innerJoin(orders, eq(orders.id, escrowHolds.orderId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(escrowHolds.releaseAt), desc(orders.placedAt))
      .limit(filter.limit ?? 2000),
    fxSnapshot(),
  ]);

  return rows
    .filter((r) => r.sellerId !== null)
    .map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.orderNumber,
      placedAt: r.placedAt,
      sellerId: r.sellerId as string,
      status: r.status,
      stage: holdStage(r),
      releaseAt: r.releaseAt,
      releasedAt: r.releasedAt,
      frozenAt: r.frozenAt,
      frozenReason: r.frozenReason,
      payoutId: r.payoutId,
      amountMinor: r.amountMinor,
      refundedMinor: r.refundedMinor,
      currency: r.currency,
      goodsSellerInrMinor: r.goodsSellerInrMinor,
      shippingInrMinor: r.shippingInrMinor,
      dutyInrMinor: r.dutyInrMinor,
      taxInrMinor: r.taxInrMinor,
      payout: holdPayout(
        {
          pricingModel: r.pricingModel,
          sellerPayoutInrMinor: r.sellerPayoutInrMinor,
          amountMinor: r.amountMinor,
          refundedMinor: r.refundedMinor,
          currency: r.currency,
          legacyGoodsInrMinor: Number(r.legacyGoodsInrMinor ?? 0),
        },
        fx,
      ),
    }));
}

/** Per-stage INR totals for a set of holds. */
export function totalsByStage(
  holds: LedgerHold[],
): Record<HoldStage, { inrMinor: number; count: number }> {
  const out = {
    in_transit: { inrMinor: 0, count: 0 },
    in_window: { inrMinor: 0, count: 0 },
    ready: { inrMinor: 0, count: 0 },
    frozen: { inrMinor: 0, count: 0 },
    paid_out: { inrMinor: 0, count: 0 },
    refunded: { inrMinor: 0, count: 0 },
  } satisfies Record<HoldStage, { inrMinor: number; count: number }>;
  for (const h of holds) {
    out[h.stage].inrMinor += h.payout.payoutInrMinor;
    out[h.stage].count += 1;
  }
  return out;
}
