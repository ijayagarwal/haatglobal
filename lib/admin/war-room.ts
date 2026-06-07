import "server-only";

/**
 * War-room daily roll-up — Plan P6.C072.
 *
 * Builds the structured payload the daily war-room email reads
 * (and which `/admin` could surface live too). Single function
 * so the cron + dashboard + post-incident replay all derive
 * from the same numbers.
 *
 * Numbers are scoped to the buyer-facing day (UTC) so the
 * cadence is predictable regardless of where on-call sits.
 */

import { and, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orders, refundRequests, sellers, supportTickets, taxLedger, users } from "@/lib/db/schema";
import { snapshotFlags } from "@/lib/flags";

export type WarRoomMetric = {
  label: string;
  value: number;
  /** Optional caption for tooltip / footnote ("INR · TCS"). */
  caption?: string;
};

export type WarRoomSnapshot = {
  /** ISO-formatted UTC date of the report window (e.g. "2026-06-03"). */
  date: string;
  metrics: WarRoomMetric[];
  /** Outstanding queue depth — the morning-glance "what's stuck". */
  queues: WarRoomMetric[];
  /** Feature flags currently flipped off. Empty array = everything on. */
  disabledFlags: Array<{ key: string; description: string }>;
};

/**
 * Compute the war-room snapshot for the UTC day that contains
 * `now`. Defaults to "today" — caller can pass yesterday for
 * the morning email that summarises the previous day.
 */
export async function buildWarRoomSnapshot(now: Date = new Date()): Promise<WarRoomSnapshot> {
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfTomorrow = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

  const [ordersAgg, signupsAgg, sellerSignups, tcsAgg, refundsPending, supportOpen] =
    await Promise.all([
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(orders)
        .where(and(gte(orders.placedAt, startOfDay), lt(orders.placedAt, startOfTomorrow))),
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(users)
        .where(and(gte(users.createdAt, startOfDay), lt(users.createdAt, startOfTomorrow))),
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(sellers)
        .where(and(gte(sellers.createdAt, startOfDay), lt(sellers.createdAt, startOfTomorrow))),
      db
        .select({
          taxableInrMinor: sql<number>`COALESCE(SUM(${taxLedger.taxableInrMinor}), 0)::bigint`,
          tcsInrMinor: sql<number>`COALESCE(SUM(${taxLedger.tcsInrMinor}), 0)::bigint`,
        })
        .from(taxLedger)
        .where(and(gte(taxLedger.accruedAt, startOfDay), lt(taxLedger.accruedAt, startOfTomorrow))),
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(refundRequests)
        .where(sql`${refundRequests.status} IN ('pending', 'contested')`),
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(supportTickets)
        .where(sql`${supportTickets.status} IN ('open', 'in_progress')`),
    ]);

  const orderCount = ordersAgg[0]?.count ?? 0;
  const signupCount = signupsAgg[0]?.count ?? 0;
  const sellerCount = sellerSignups[0]?.count ?? 0;
  const supplyValue = Number(tcsAgg[0]?.taxableInrMinor ?? 0);
  const tcs = Number(tcsAgg[0]?.tcsInrMinor ?? 0);
  const refundsOpen = refundsPending[0]?.count ?? 0;
  const supportInbox = supportOpen[0]?.count ?? 0;

  const flags = snapshotFlags().filter((f) => !f.enabled);

  return {
    date: startOfDay.toISOString().slice(0, 10),
    metrics: [
      { label: "Orders", value: orderCount },
      { label: "Buyer signups", value: signupCount },
      { label: "Seller signups", value: sellerCount },
      { label: "Supply value", value: supplyValue, caption: "INR · minor units" },
      { label: "TCS accrued", value: tcs, caption: "INR · minor units · 1%" },
    ],
    queues: [
      { label: "Refunds — pending/contested", value: refundsOpen },
      { label: "Support — open + in-progress", value: supportInbox },
    ],
    disabledFlags: flags.map((f) => ({ key: f.key, description: f.description })),
  };
}
