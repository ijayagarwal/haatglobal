/**
 * Seller dashboard metrics.
 *
 * One place every metric the seller dashboard surfaces is computed. The
 * dashboard imports `getDashboardMetrics(seller)` and reads the bundle —
 * never duplicates the math inline. That way when the orders / shipments
 * / escrow_holds tables land in P3-P4 we update *this* file and every
 * tile updates with it.
 *
 * Windowed metrics (this-week / this-month / pending) return honest zeros
 * until the underlying tables exist. The function shape is the contract.
 *
 * All amounts are INR paise (integer) — same convention as
 * products.basePriceInr. The tile formatter converts to rupees at render.
 *
 * Pure functions: no side effects. Pass a Seller row in, get numbers out.
 * That keeps every metric trivially testable without a DB harness.
 */

import type { Seller } from "@/lib/db/schema";

export type DashboardMetrics = {
  /** Lifetime orders count, from sellers.total_orders rollup. */
  totalOrders: number;
  /** Orders delivered in the last 7 days. 0 until orders table lands (P3). */
  ordersThisWeek: number;
  /** GMV (paise) in the calendar month so far. 0 until orders land (P3). */
  gmvThisMonthInr: number;
  /** Funds held in escrow waiting on release (paise). 0 until P4. */
  pendingPayoutInr: number;
  /** Lifetime average rating, or null when there are no reviews yet. */
  avgRating: number | null;
};

/**
 * Snapshot every dashboard metric for a seller in one synchronous pass over
 * the row we already have. Cheap; safe to call on every dashboard load.
 */
export function getDashboardMetrics(seller: Seller | null): DashboardMetrics {
  if (!seller) {
    return {
      totalOrders: 0,
      ordersThisWeek: 0,
      gmvThisMonthInr: 0,
      pendingPayoutInr: 0,
      avgRating: null,
    };
  }

  return {
    totalOrders: seller.totalOrders ?? 0,
    // Windowed metrics need the orders table — return 0 honestly until P3.
    ordersThisWeek: 0,
    gmvThisMonthInr: 0,
    // Escrow holds land in P4. Until then there's nothing in flight.
    pendingPayoutInr: 0,
    avgRating: seller.avgRating ?? null,
  };
}

/**
 * Human-readable subtitle for each tile. Null when the metric has its own
 * story (a non-zero number speaks for itself); a string when zero needs
 * explaining ("No orders yet" beats a bare 0).
 */
export function metricSubtitles(m: DashboardMetrics): {
  ordersThisWeek: string | null;
  gmvThisMonth: string | null;
  pendingPayout: string | null;
  avgRating: string | null;
} {
  return {
    ordersThisWeek: m.totalOrders === 0 ? "No orders yet" : null,
    gmvThisMonth: m.totalOrders === 0 ? "Nothing shipped this month" : null,
    pendingPayout: m.pendingPayoutInr === 0 ? "Nothing in escrow yet" : null,
    avgRating: m.avgRating === null ? "No reviews yet" : null,
  };
}
