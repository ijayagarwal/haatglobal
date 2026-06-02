import "server-only";

/**
 * Seller's sample-to-order stats — Plan P5.C050.
 *
 * Tells a trade-tier seller how many samples they've sent + how
 * many converted into a non-sample order from the same buyer.
 * Surfaces on the seller dashboard so the seller can see the lift
 * the sample programme actually generates.
 *
 * "Converted" = the sample's buyer placed any later non-sample
 * order with this seller. Multiple subsequent orders count as one
 * conversion (one buyer = one conversion event).
 */

import { and, countDistinct, eq, exists, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orderItems, orders } from "@/lib/db/schema";

export type SampleStats = {
  sent: number;
  converted: number;
  conversionRate: number | null;
};

export async function getSampleStatsForSeller(sellerId: string): Promise<SampleStats> {
  // Distinct buyers who have received a sample from this seller.
  const sampleBuyersQuery = db
    .select({
      buyerUserId: orders.userId,
      sampleDeliveredAt: orders.placedAt,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(and(eq(orderItems.sellerId, sellerId), eq(orders.isSample, true)))
    .as("sample_buyers");

  const [sentRow] = await db
    .select({ n: countDistinct(sampleBuyersQuery.buyerUserId) })
    .from(sampleBuyersQuery);
  const sent = Number(sentRow?.n ?? 0);

  if (sent === 0) {
    return { sent: 0, converted: 0, conversionRate: null };
  }

  // Buyers who placed any non-sample order from this seller.
  // We count one conversion per buyer, so countDistinct.
  const [convertedRow] = await db
    .select({ n: countDistinct(orders.userId) })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(orderItems.sellerId, sellerId),
        eq(orders.isSample, false),
        // The buyer must also have a sample with this seller —
        // otherwise it's a regular sale, not a sample conversion.
        exists(
          db
            .select({ one: sql`1` })
            .from(sampleBuyersQuery)
            .where(eq(sampleBuyersQuery.buyerUserId, orders.userId)),
        ),
      ),
    );
  const converted = Number(convertedRow?.n ?? 0);

  return {
    sent,
    converted,
    conversionRate: sent === 0 ? null : converted / sent,
  };
}
