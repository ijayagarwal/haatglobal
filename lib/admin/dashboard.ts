import "server-only";

/**
 * The admin dashboard's numbers — trading (GMV, orders, AOV), signups, the
 * live catalogue, and the last 30 days' margin — in one loader, so the page
 * only renders and the queries can be tested on their own.
 *
 * Dates inside raw sql`` go in as ISO strings: drizzle's postgres-js driver
 * can't send a JS Date there (lib/db/date-serializers.ts restores that
 * globally too — this keeps the dashboard correct on its own).
 */

import { and, desc, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { escrowHolds, orders, products, sellers, users } from "@/lib/db/schema";
import { HardcodedFxProvider } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { foreignMinorToInrMinor } from "@/lib/payouts/batch-pure";

const PAID = ["paid", "processing", "shipped", "delivered"] as const;

export type AdminDashboardData = {
  gmvInrMinor: { d1: number; d7: number; d30: number };
  orders: { d1: number; d7: number; d30: number };
  discounts30InrMinor: number;
  signups: { d7: number; d30: number };
  liveProducts: number;
  liveSellers: number;
  margin: { goodsListInrMinor: number; goodsSellerInrMinor: number; commissionsInrMinor: number };
  recent: Array<{
    orderNumber: string;
    status: string;
    totalMinor: number;
    currency: string;
    placedAt: Date | null;
    country: string | null;
  }>;
};

export async function loadAdminDashboard(now: Date = new Date()): Promise<AdminDashboardData> {
  const since = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const iso = (days: number) => since(days).toISOString();
  const fx = await new HardcodedFxProvider().getRates();
  const toInr = (minor: number, currency: string) => {
    try {
      return foreignMinorToInrMinor(minor, currency as Currency, fx);
    } catch {
      return 0;
    }
  };

  const [orderAgg, signups, liveProducts, liveSellers, margin, recent] = await Promise.all([
    db
      .select({
        currency: orders.currency,
        d1: sql<string>`COALESCE(SUM(${orders.totalMinor}) FILTER (WHERE ${orders.placedAt} >= ${iso(1)}), 0)::bigint`,
        d7: sql<string>`COALESCE(SUM(${orders.totalMinor}) FILTER (WHERE ${orders.placedAt} >= ${iso(7)}), 0)::bigint`,
        d30: sql<string>`COALESCE(SUM(${orders.totalMinor}), 0)::bigint`,
        n1: sql<number>`COUNT(*) FILTER (WHERE ${orders.placedAt} >= ${iso(1)})::int`,
        n7: sql<number>`COUNT(*) FILTER (WHERE ${orders.placedAt} >= ${iso(7)})::int`,
        n30: sql<number>`COUNT(*)::int`,
        disc30: sql<string>`COALESCE(SUM(${orders.discountMinor}), 0)::bigint`,
      })
      .from(orders)
      .where(and(gte(orders.placedAt, since(30)), inArray(orders.status, [...PAID])))
      .groupBy(orders.currency),
    db
      .select({
        d7: sql<number>`COUNT(*) FILTER (WHERE ${users.createdAt} >= ${iso(7)})::int`,
        d30: sql<number>`COUNT(*)::int`,
      })
      .from(users)
      .where(gte(users.createdAt, since(30))),
    db
      .select({ n: sql<number>`COUNT(*)::int` })
      .from(products)
      .where(sql`${products.status} = 'published'`),
    db
      .select({ n: sql<number>`COUNT(*)::int` })
      .from(sellers)
      .where(and(isNotNull(sellers.adminApprovedAt), sql`${sellers.suspendedAt} IS NULL`)),
    db
      .select({
        goodsList: sql<string>`COALESCE(SUM(${escrowHolds.goodsListInrMinor}), 0)::bigint`,
        goodsSeller: sql<string>`COALESCE(SUM(${escrowHolds.goodsSellerInrMinor}), 0)::bigint`,
        commissions: sql<string>`COALESCE((SELECT SUM(e.amount_inr_minor) FROM ambassador_earnings e WHERE e.kind = 'commission' AND e.status <> 'reversed' AND e.created_at >= ${iso(30)}), 0)::bigint`,
      })
      .from(escrowHolds)
      .where(
        and(
          gte(escrowHolds.heldAt, since(30)),
          sql`${escrowHolds.pricingModel} = 'seller_price'`,
          sql`${escrowHolds.status} <> 'refunded'`,
        ),
      )
      // The margin panel is a nicety; never let it take the dashboard down.
      .catch(() => [{ goodsList: "0", goodsSeller: "0", commissions: "0" }]),
    db
      .select({
        orderNumber: orders.orderNumber,
        status: orders.status,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
        placedAt: orders.placedAt,
        country: sql<string | null>`${orders.shipTo}->>'country'`,
      })
      .from(orders)
      .orderBy(desc(orders.placedAt))
      .limit(8),
  ]);

  // Postgres bigint sums arrive as strings on postgres.js — always Number().
  const sum = (pick: (r: (typeof orderAgg)[number]) => string | number, money = true) =>
    orderAgg.reduce(
      (s, r) => s + (money ? toInr(Number(pick(r)), r.currency) : Number(pick(r))),
      0,
    );
  const m = margin[0] ?? { goodsList: "0", goodsSeller: "0", commissions: "0" };

  return {
    gmvInrMinor: { d1: sum((r) => r.d1), d7: sum((r) => r.d7), d30: sum((r) => r.d30) },
    orders: {
      d1: sum((r) => r.n1, false),
      d7: sum((r) => r.n7, false),
      d30: sum((r) => r.n30, false),
    },
    discounts30InrMinor: sum((r) => r.disc30),
    signups: { d7: Number(signups[0]?.d7 ?? 0), d30: Number(signups[0]?.d30 ?? 0) },
    liveProducts: Number(liveProducts[0]?.n ?? 0),
    liveSellers: Number(liveSellers[0]?.n ?? 0),
    margin: {
      goodsListInrMinor: Number(m.goodsList),
      goodsSellerInrMinor: Number(m.goodsSeller),
      commissionsInrMinor: Number(m.commissions),
    },
    recent: recent.map((o) => ({
      orderNumber: o.orderNumber,
      status: o.status,
      totalMinor: Number(o.totalMinor),
      currency: o.currency,
      placedAt: o.placedAt,
      country: o.country ?? null,
    })),
  };
}
