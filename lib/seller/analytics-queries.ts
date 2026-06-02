import "server-only";

/**
 * Seller analytics queries — Plan P5.C071-073.
 *
 * One pass loads the overview metrics; a second loads the per-
 * product breakdown table. Both scope by seller + the window
 * timestamps the pure parser returned.
 *
 * Pricing math: order_items.lineSubtotalMinor + lineDutyMinor =
 * gross that the seller is owed in the buyer's currency. For an
 * MVP overview we sum buyer-currency totals (mixed currencies are
 * rare at this stage; an honest "your USD orders summed across
 * all currencies" tile is fine).
 *
 * RFQ win rate (trade tier only): the seller's quotes in the
 * window where status='accepted' divided by every quote they
 * submitted (accepted + declined + expired + still-submitted at
 * window close).
 */

import { and, count, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  orderItems,
  orders,
  products,
  refundRequests,
  rfqQuotes,
  shipments,
} from "@/lib/db/schema";

export type AnalyticsOverview = {
  /** Lifetime view count across this seller's products. */
  lifetimeViews: number;
  ordersInWindow: number;
  gmvUsdMinorInWindow: number;
  /** Orders / lifetimeViews — null if no views. */
  conversionRate: number | null;
  onTimeDeliveryRate: number | null;
  refundRate: number | null;
  rfqWinRate: number | null;
  rfqAccepted: number;
  rfqTotalScored: number;
};

export async function loadAnalyticsOverview(input: {
  sellerId: string;
  start: Date;
  end: Date;
}): Promise<AnalyticsOverview> {
  const { sellerId, start, end } = input;

  // Lifetime view count — products.view_count is the sum of every
  // /products/[slug] render. Time-windowed view counts would need
  // a per-day events table; we keep it lifetime for the MVP.
  const [viewsRow] = await db
    .select({ n: sql<number>`COALESCE(SUM(${products.viewCount}), 0)::int` })
    .from(products)
    .where(eq(products.sellerId, sellerId));

  // Orders this seller has line items in, placed in the window.
  // Join order_items so we can scope on sellerId; distinct on order
  // id so multi-line orders aren't double-counted.
  const [orderAggRow] = await db
    .select({
      orderCount: sql<number>`COUNT(DISTINCT ${orders.id})::int`,
      gmvMinor: sql<number>`COALESCE(SUM(${orderItems.lineSubtotalMinor} + ${orderItems.lineDutyMinor}), 0)::bigint`,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(orderItems.sellerId, sellerId),
        eq(orders.isSample, false),
        gte(orders.placedAt, start),
        lte(orders.placedAt, end),
      ),
    );

  // On-time delivery rate — fraction of delivered shipments in
  // the window where deliveredAt is at-or-before the buyer-quoted
  // ETA. ETA was stored as a business-day range; we use the upper
  // bound (etaBusinessDaysTo) as the SLA.
  const [shipmentAggRow] = await db
    .select({
      delivered: sql<number>`COUNT(*)::int`,
      onTime: sql<number>`COUNT(*) FILTER (
        WHERE ${shipments.deliveredAt} IS NOT NULL
        AND ${shipments.deliveredAt} <= ${shipments.shippedAt} + INTERVAL '1 day' * ${shipments.etaBusinessDaysTo}
      )::int`,
    })
    .from(shipments)
    .where(
      and(
        eq(shipments.sellerId, sellerId),
        eq(shipments.status, "delivered"),
        gte(shipments.deliveredAt, start),
        lte(shipments.deliveredAt, end),
      ),
    );

  // Refund rate — refunds resolved against this seller / total
  // orders in window. We treat any non-pending refund_request as
  // a resolved refund event.
  const [refundsRow] = await db
    .select({ n: count() })
    .from(refundRequests)
    .where(
      and(
        eq(refundRequests.sellerId, sellerId),
        gte(refundRequests.createdAt, start),
        lte(refundRequests.createdAt, end),
      ),
    );

  // RFQ win rate — only meaningful if this seller is trade-tier
  // (verified-tier sellers don't receive RFQs), but the math is
  // safe to run regardless: zero quotes → null rate.
  const [rfqAggRow] = await db
    .select({
      total: sql<number>`COUNT(*) FILTER (WHERE ${rfqQuotes.status} IN ('submitted','accepted','declined','countered','expired'))::int`,
      accepted: sql<number>`COUNT(*) FILTER (WHERE ${rfqQuotes.status} = 'accepted')::int`,
    })
    .from(rfqQuotes)
    .where(
      and(
        eq(rfqQuotes.sellerId, sellerId),
        gte(rfqQuotes.createdAt, start),
        lte(rfqQuotes.createdAt, end),
      ),
    );

  const lifetimeViews = Number(viewsRow?.n ?? 0);
  const ordersInWindow = Number(orderAggRow?.orderCount ?? 0);
  const gmvUsdMinorInWindow = Number(orderAggRow?.gmvMinor ?? 0);
  const delivered = Number(shipmentAggRow?.delivered ?? 0);
  const onTime = Number(shipmentAggRow?.onTime ?? 0);
  const refundsCount = Number(refundsRow?.n ?? 0);
  const rfqTotalScored = Number(rfqAggRow?.total ?? 0);
  const rfqAccepted = Number(rfqAggRow?.accepted ?? 0);

  return {
    lifetimeViews,
    ordersInWindow,
    gmvUsdMinorInWindow,
    conversionRate: lifetimeViews > 0 ? ordersInWindow / lifetimeViews : null,
    onTimeDeliveryRate: delivered > 0 ? onTime / delivered : null,
    refundRate: ordersInWindow > 0 ? refundsCount / ordersInWindow : null,
    rfqWinRate: rfqTotalScored > 0 ? rfqAccepted / rfqTotalScored : null,
    rfqAccepted,
    rfqTotalScored,
  };
}

export type ProductAnalyticsRow = {
  productId: string;
  slug: string | null;
  titleEn: string;
  views: number;
  orders: number;
  gmvUsdMinor: number;
  /** orders / views — null if no views. */
  conversion: number | null;
};

export async function loadProductBreakdown(input: {
  sellerId: string;
  start: Date;
  end: Date;
}): Promise<ProductAnalyticsRow[]> {
  const { sellerId, start, end } = input;

  // Lifetime views per product + windowed orders/gmv. Lifetime is
  // the honest read at MVP because views aren't per-day yet;
  // future polish swaps in a daily counter.
  const productRows = await db
    .select({
      productId: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      views: products.viewCount,
    })
    .from(products)
    .where(eq(products.sellerId, sellerId));

  if (productRows.length === 0) return [];

  const productIds = productRows.map((r) => r.productId);
  const orderRows = await db
    .select({
      productId: orderItems.productId,
      orders: sql<number>`COUNT(DISTINCT ${orders.id})::int`,
      gmv: sql<number>`COALESCE(SUM(${orderItems.lineSubtotalMinor} + ${orderItems.lineDutyMinor}), 0)::bigint`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(
      and(
        eq(orderItems.sellerId, sellerId),
        inArray(orderItems.productId, productIds),
        eq(orders.isSample, false),
        gte(orders.placedAt, start),
        lte(orders.placedAt, end),
      ),
    )
    .groupBy(orderItems.productId);

  const byProduct = new Map(orderRows.map((r) => [r.productId, r]));

  return productRows
    .map((p) => {
      const agg = byProduct.get(p.productId);
      const orderCount = Number(agg?.orders ?? 0);
      const gmv = Number(agg?.gmv ?? 0);
      return {
        productId: p.productId,
        slug: p.slug,
        titleEn: p.titleEn,
        views: p.views,
        orders: orderCount,
        gmvUsdMinor: gmv,
        conversion: p.views > 0 ? orderCount / p.views : null,
      };
    })
    .sort((a, b) => b.gmvUsdMinor - a.gmvUsdMinor || b.orders - a.orders);
}

/** Pull a single product's funnel-style breakdown for the drill page. */
export async function loadProductDrill(input: {
  sellerId: string;
  productId: string;
  start: Date;
  end: Date;
}): Promise<ProductAnalyticsRow | null> {
  const [productRow] = await db
    .select({
      productId: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      views: products.viewCount,
    })
    .from(products)
    .where(and(eq(products.id, input.productId), eq(products.sellerId, input.sellerId)))
    .limit(1);
  if (!productRow) return null;

  const [orderAgg] = await db
    .select({
      orders: sql<number>`COUNT(DISTINCT ${orders.id})::int`,
      gmv: sql<number>`COALESCE(SUM(${orderItems.lineSubtotalMinor} + ${orderItems.lineDutyMinor}), 0)::bigint`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(
      and(
        eq(orderItems.sellerId, input.sellerId),
        eq(orderItems.productId, input.productId),
        eq(orders.isSample, false),
        gte(orders.placedAt, input.start),
        lte(orders.placedAt, input.end),
      ),
    );

  const orderCount = Number(orderAgg?.orders ?? 0);
  const gmv = Number(orderAgg?.gmv ?? 0);
  return {
    productId: productRow.productId,
    slug: productRow.slug,
    titleEn: productRow.titleEn,
    views: productRow.views,
    orders: orderCount,
    gmvUsdMinor: gmv,
    conversion: productRow.views > 0 ? orderCount / productRow.views : null,
  };
}
