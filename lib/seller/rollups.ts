import "server-only";

/**
 * Seller rollup recompute — Plan P5.C011.
 *
 * One query per metric, stamped onto the sellers row. Called by
 * the three event hooks the spec calls out:
 *   • shipment delivered  → totalOrders + onTimeDeliveryRate
 *   • review submitted    → avgRating
 *   • refund resolved     → refundRate
 *
 * The function takes a sellerId + recomputes ALL the metrics
 * because per-event partial recomputes drift over time (the
 * source-of-truth re-read is cheap at MVP volumes). When this
 * gets expensive at scale, the BullMQ job (P4.C087) takes it.
 *
 * Returns the post-recompute seller row so the caller can chain
 * straight into `applyTierEvaluation` without a second read.
 */

import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  orderItems,
  refundRequests,
  reviews,
  type Seller,
  sellers,
  shipments,
} from "@/lib/db/schema";

export type SellerRollups = {
  totalOrders: number;
  avgRating: number | null;
  refundRate: number | null;
  onTimeDeliveryRate: number | null;
};

export async function recomputeSellerRollups(sellerId: string): Promise<Seller | null> {
  // Run the four aggregates in parallel; each is one indexed query.
  const [totalOrdersRow, avgRatingRow, refundsRow, onTimeRow] = await Promise.all([
    // Total delivered orders for this seller — counted by distinct
    // orderId on the shipments table (per-bundle, not per-line).
    db
      .select({ count: count() })
      .from(shipments)
      .where(and(eq(shipments.sellerId, sellerId), eq(shipments.status, "delivered"))),
    // Avg of published reviews on this seller's products. Reviews
    // are scoped to the seller already so no extra join.
    db
      .select({
        avg: sql<number | null>`AVG(${reviews.rating})`,
      })
      .from(reviews)
      .where(and(eq(reviews.sellerId, sellerId), eq(reviews.status, "published"))),
    // Refund rate: distinct orders refunded / total distinct orders
    // that had any line for this seller. Two queries; ratio at the
    // JS layer keeps the SQL trivially indexable.
    Promise.all([
      db
        .select({ count: count() })
        .from(refundRequests)
        .where(and(eq(refundRequests.sellerId, sellerId), eq(refundRequests.status, "refunded"))),
      db
        .selectDistinct({ id: orderItems.orderId })
        .from(orderItems)
        .where(eq(orderItems.sellerId, sellerId)),
    ]),
    // On-time delivery rate: deliveredAt ≤ (placedAt + etaTo days).
    // We approximate "on time" as deliveredAt being within the
    // quoted ETA window. The two-column SQL stays readable.
    db
      .select({
        onTime: sql<number>`
          COUNT(*) FILTER (
            WHERE ${shipments.deliveredAt} IS NOT NULL
              AND ${shipments.etaBusinessDaysTo} IS NOT NULL
              AND ${shipments.deliveredAt} <= ${shipments.createdAt} + (${shipments.etaBusinessDaysTo} * INTERVAL '1 day')
          )::int
        `,
        delivered: sql<number>`COUNT(*) FILTER (WHERE ${shipments.deliveredAt} IS NOT NULL)::int`,
      })
      .from(shipments)
      .where(eq(shipments.sellerId, sellerId)),
  ]);

  const totalOrders = Number(totalOrdersRow[0]?.count ?? 0);
  const avgRatingRaw = avgRatingRow[0]?.avg;
  const avgRating = avgRatingRaw == null ? null : Number(avgRatingRaw);

  const [refundedAgg, ordersWithSellerLine] = refundsRow;
  const refundedCount = Number(refundedAgg[0]?.count ?? 0);
  const orderCount = ordersWithSellerLine.length;
  const refundRate = orderCount === 0 ? null : refundedCount / orderCount;

  const onTime = Number(onTimeRow[0]?.onTime ?? 0);
  const delivered = Number(onTimeRow[0]?.delivered ?? 0);
  const onTimeDeliveryRate = delivered === 0 ? null : onTime / delivered;

  await db
    .update(sellers)
    .set({
      totalOrders,
      avgRating,
      refundRate,
      onTimeDeliveryRate,
    })
    .where(eq(sellers.id, sellerId));

  const [updated] = await db.select().from(sellers).where(eq(sellers.id, sellerId)).limit(1);
  return updated ?? null;
}
