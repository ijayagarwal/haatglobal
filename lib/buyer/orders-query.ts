/**
 * Pure helpers for the /account/orders URL state.
 *
 * Mirrors the category + search query parsers: tests can exercise the
 * allow-lists + page clamping without the DB stack.
 *
 * Status buckets (NOT raw `orders.status` enum values) — a small grouping
 * that maps cleanly to what a buyer is actually trying to find:
 *
 *   • active     → paid, processing, shipped  (in flight)
 *   • delivered  → delivered                  (landed)
 *   • cancelled  → cancelled, refunded        (closed without delivery)
 *   • all        → no status filter
 *
 * Date buckets — "last 30 days", "last 90 days", "all". Free-form date
 * pickers add UI complexity for a list that almost always has <50 rows;
 * the bucket choice is the honest one for MVP.
 */

import type { Order } from "@/lib/db/schema";

export const ORDERS_STATUS_BUCKETS = ["all", "active", "delivered", "cancelled"] as const;
export type OrdersStatusBucket = (typeof ORDERS_STATUS_BUCKETS)[number];

export const ORDERS_DATE_BUCKETS = ["all", "30d", "90d"] as const;
export type OrdersDateBucket = (typeof ORDERS_DATE_BUCKETS)[number];

export const ORDERS_PAGE_SIZE = 10;

export type OrdersQuery = {
  status: OrdersStatusBucket;
  date: OrdersDateBucket;
  page: number;
};

const EMPTY: OrdersQuery = { status: "all", date: "all", page: 1 };

export function parseOrdersQuery(raw: Record<string, string | string[] | undefined>): OrdersQuery {
  const first = (k: string): string | undefined => {
    const v = raw[k];
    if (Array.isArray(v)) return v[0];
    return v;
  };
  const statusRaw = first("status");
  const dateRaw = first("date");
  const pageRaw = first("page");

  return {
    status: (ORDERS_STATUS_BUCKETS as readonly string[]).includes(statusRaw ?? "")
      ? (statusRaw as OrdersStatusBucket)
      : "all",
    date: (ORDERS_DATE_BUCKETS as readonly string[]).includes(dateRaw ?? "")
      ? (dateRaw as OrdersDateBucket)
      : "all",
    page: clampPage(pageRaw),
  };
}

function clampPage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n > 1000) return 1000;
  return n;
}

export function buildOrdersHref(input: Partial<OrdersQuery>): string {
  const q: OrdersQuery = { ...EMPTY, ...input };
  const params = new URLSearchParams();
  if (q.status !== "all") params.set("status", q.status);
  if (q.date !== "all") params.set("date", q.date);
  if (q.page > 1) params.set("page", String(q.page));
  const qs = params.toString();
  return qs ? `/account/orders?${qs}` : "/account/orders";
}

/**
 * Maps a UI bucket to the raw `orders.status` enum values it covers.
 * Pure; the page calls this then passes the list to a Drizzle inArray.
 */
export function statusValuesFor(bucket: OrdersStatusBucket): Order["status"][] | null {
  switch (bucket) {
    case "all":
      return null;
    case "active":
      return ["paid", "processing", "shipped", "pending"];
    case "delivered":
      return ["delivered"];
    case "cancelled":
      return ["cancelled", "refunded"];
  }
}

/**
 * Maps a date bucket to the cutoff `placedAt` must be on/after, or
 * null for "all time". `now` is injectable for testing.
 */
export function dateCutoffFor(bucket: OrdersDateBucket, now: Date = new Date()): Date | null {
  if (bucket === "all") return null;
  const days = bucket === "30d" ? 30 : 90;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}
