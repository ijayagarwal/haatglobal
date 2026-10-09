import "server-only";

/**
 * Live order-backed numbers for the seller dashboard home.
 *
 * getDashboardMetrics (lib/seller/metrics.ts) reads the sellers-row
 * rollups, which only move when the rollup recompute runs. This module
 * reads the orders tables directly so the dashboard reflects reality
 * the moment an order lands:
 *
 *   • recentOrders      — last 5 orders touching this seller, in the
 *                         <RecentOrdersTable /> row shape.
 *   • ordersThisWeek    — orders placed in the trailing 7 days.
 *   • gmvThisMonthInr   — INR paise GMV in the current calendar month
 *                         (the seller's own price × qty — what they
 *                         earn, in INR; legacy lines fall back to the
 *                         unit price, which then WAS the seller's).
 *
 * One round trip for the aggregates + one for the recent rows; both
 * filtered on orderItems.sellerId which is indexed.
 */

import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { RecentOrderRow } from "@/components/seller/RecentOrdersTable";
import { db } from "@/lib/db/client";
import { orderItems, orders, shipments } from "@/lib/db/schema";

export type SellerOrderSnapshot = {
  recentOrders: RecentOrderRow[];
  ordersThisWeek: number;
  gmvThisMonthInrMinor: number;
};

function rowStatus(shipmentStatus: string | null): RecentOrderRow["status"] {
  switch (shipmentStatus) {
    case "packed":
      return "packed";
    case "shipped":
      return "shipped";
    case "in_transit":
    case "out_for_delivery":
    case "exception":
      return "in_transit";
    case "delivered":
      return "delivered";
    case "cancelled":
      return "cancelled";
    default:
      // null or pending_pack — the order exists, nothing shipped yet.
      return "placed";
  }
}

export async function loadSellerOrderSnapshot(sellerId: string): Promise<SellerOrderSnapshot> {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [recentRows, weekAgg, monthAgg] = await Promise.all([
    db
      .select({
        orderNumber: orders.orderNumber,
        placedAt: orders.placedAt,
        buyerName: sql<string>`${orders.shipTo}->>'fullName'`,
        buyerCountry: sql<string>`${orders.shipTo}->>'country'`,
        shipmentStatus: shipments.status,
        itemsCount: sql<number>`SUM(${orderItems.qty})::int`,
        totalInrMinor: sql<number>`SUM(COALESCE(${orderItems.sellerUnitPriceInrMinor}, ${orderItems.unitPriceInrMinor}) * ${orderItems.qty})::bigint`,
      })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .leftJoin(shipments, and(eq(shipments.orderId, orders.id), eq(shipments.sellerId, sellerId)))
      .where(eq(orderItems.sellerId, sellerId))
      .groupBy(orders.id, orders.orderNumber, orders.placedAt, orders.shipTo, shipments.status)
      .orderBy(desc(orders.placedAt))
      .limit(5),
    db
      .select({ count: sql<number>`COUNT(DISTINCT ${orders.id})::int` })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(and(eq(orderItems.sellerId, sellerId), gte(orders.placedAt, weekAgo))),
    db
      .select({
        gmv: sql<number>`COALESCE(SUM(COALESCE(${orderItems.sellerUnitPriceInrMinor}, ${orderItems.unitPriceInrMinor}) * ${orderItems.qty}), 0)::bigint`,
      })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(and(eq(orderItems.sellerId, sellerId), gte(orders.placedAt, startOfMonth))),
  ]);

  return {
    recentOrders: recentRows.map((r) => ({
      orderNumber: r.orderNumber,
      placedAt: r.placedAt,
      buyerName: r.buyerName ?? "Buyer",
      buyerCountryCode: r.buyerCountry ?? null,
      itemsCount: Number(r.itemsCount),
      totalInr: Number(r.totalInrMinor),
      status: rowStatus(r.shipmentStatus),
    })),
    ordersThisWeek: Number(weekAgg[0]?.count ?? 0),
    gmvThisMonthInrMinor: Number(monthAgg[0]?.gmv ?? 0),
  };
}
