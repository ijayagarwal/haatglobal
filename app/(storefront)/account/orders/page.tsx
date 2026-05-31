import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import {
  buildOrdersHref,
  dateCutoffFor,
  ORDERS_PAGE_SIZE,
  type OrdersDateBucket,
  type OrdersStatusBucket,
  parseOrdersQuery,
  statusValuesFor,
} from "@/lib/buyer/orders-query";
import { db } from "@/lib/db/client";
import { orderItems, orders } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata = {
  title: "Your orders",
};

const STATUS_FILTERS: Array<{ value: OrdersStatusBucket; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

const DATE_FILTERS: Array<{ value: OrdersDateBucket; label: string }> = [
  { value: "all", label: "All time" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
];

/**
 * /account/orders — Build Spec §6 / §B-05 list.
 *
 * Authed-only (anonymous → /login?next=/account/orders). Lists every
 * order owned by this user, newest first. URL-driven filter chips (status
 * bucket + date bucket) and `?page=N+1` pagination, same shape as the
 * category + search pages so the filter vocabulary feels consistent.
 *
 * Guest orders aren't listed here — they're recovered via order number +
 * email. The /account/orders surface is intentionally the authed-only
 * "what I've bought" view.
 *
 * Per-row: order #, placed, item count, total, status pill, "Track" link
 * → /orders/[orderNumber] (the full tracking page).
 */
export default async function BuyerOrdersPage({ searchParams }: { searchParams: SearchParams }) {
  const profile = await requireUser("/account/orders");
  const raw = await searchParams;
  const query = parseOrdersQuery(raw);

  // ---- Build the WHERE chain. -------------------------------------
  const conditions = [eq(orders.userId, profile.id)];
  const statusValues = statusValuesFor(query.status);
  if (statusValues) conditions.push(inArray(orders.status, statusValues));
  const cutoff = dateCutoffFor(query.date);
  if (cutoff) conditions.push(gte(orders.placedAt, cutoff));

  // ---- Page-window query: rows + per-row item count. --------------
  // Take pageSize+1 so we know if there's a next page without a count(*).
  const offset = (query.page - 1) * ORDERS_PAGE_SIZE;
  const itemCountSubquery = db
    .select({
      orderId: orderItems.orderId,
      itemCount: sql<number>`SUM(${orderItems.qty})::int`.as("item_count"),
    })
    .from(orderItems)
    .groupBy(orderItems.orderId)
    .as("itemcounts");

  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      placedAt: orders.placedAt,
      totalMinor: orders.totalMinor,
      currency: orders.currency,
      status: orders.status,
      itemCount: itemCountSubquery.itemCount,
    })
    .from(orders)
    .leftJoin(itemCountSubquery, eq(itemCountSubquery.orderId, orders.id))
    .where(and(...conditions))
    .orderBy(desc(orders.placedAt))
    .limit(ORDERS_PAGE_SIZE + 1)
    .offset(offset);

  const hasMore = rows.length > ORDERS_PAGE_SIZE;
  const visible = hasMore ? rows.slice(0, ORDERS_PAGE_SIZE) : rows;
  const isFiltered = query.status !== "all" || query.date !== "all";
  const nextHref = hasMore ? buildOrdersHref({ ...query, page: query.page + 1 }) : null;
  const clearAllHref = buildOrdersHref({});

  return (
    <main className="mx-auto max-w-3xl px-6 py-12 md:px-8 md:py-16">
      <header className="mb-10">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Your orders</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Everything you've sent for.
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          One row per order. Tap "Track" to see the timeline, shipments, and items.
        </p>
      </header>

      <nav
        aria-label="Filter orders"
        className="border-mist mb-6 flex flex-wrap items-center gap-4 border-b pb-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => {
            const active = query.status === f.value;
            return (
              <Link
                key={f.value}
                href={buildOrdersHref({ ...query, status: f.value, page: 1 })}
                className={
                  active
                    ? "bg-ink text-paper rounded-pill px-3 py-1 text-body-sm"
                    : "border-mist text-stone hover:text-ink hover:border-ink rounded-pill border px-3 py-1 text-body-sm"
                }
              >
                {f.label}
              </Link>
            );
          })}
        </div>
        <div className="text-caption text-stone ms-auto flex flex-wrap items-center gap-3">
          {DATE_FILTERS.map((f) => {
            const active = query.date === f.value;
            return (
              <Link
                key={f.value}
                href={buildOrdersHref({ ...query, date: f.value, page: 1 })}
                className={
                  active
                    ? "text-ink underline underline-offset-4"
                    : "text-stone hover:text-ink underline-offset-4 hover:underline"
                }
              >
                {f.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {visible.length === 0 ? (
        <Empty isFiltered={isFiltered} clearAllHref={clearAllHref} />
      ) : (
        <>
          <ul className="border-mist bg-paper rounded-card divide-mist divide-y border">
            {visible.map((r) => (
              <li
                key={r.id}
                className="hover:bg-bone-d/40 flex flex-wrap items-baseline gap-x-5 gap-y-2 px-5 py-4 transition-colors"
              >
                <div className="font-mono text-body-sm">
                  <Link
                    href={`/orders/${r.orderNumber}`}
                    className="text-ink underline-offset-4 hover:underline"
                  >
                    {r.orderNumber}
                  </Link>
                </div>
                <div className="text-caption text-stone">{formatDate(r.placedAt)}</div>
                <div className="text-caption text-stone">
                  {r.itemCount ?? 0} {(r.itemCount ?? 0) === 1 ? "piece" : "pieces"}
                </div>
                <div className="text-body text-ink tabular-nums ms-auto font-serif">
                  {formatCurrency(r.totalMinor, r.currency, { fromMinor: true })}
                </div>
                <StatusPill status={r.status} />
                <Link
                  href={`/orders/${r.orderNumber}`}
                  className="text-body-sm text-ink ms-2 underline-offset-4 hover:underline"
                >
                  Track →
                </Link>
              </li>
            ))}
          </ul>
          {nextHref && (
            <div className="mt-8 flex justify-center">
              <Link
                href={nextHref}
                className="bg-ink text-paper hover:bg-ink/90 rounded-xs px-6 py-2.5 text-body-sm font-medium"
              >
                Load {ORDERS_PAGE_SIZE} more
              </Link>
            </div>
          )}
        </>
      )}
    </main>
  );
}

function Empty({ isFiltered, clearAllHref }: { isFiltered: boolean; clearAllHref: string }) {
  return (
    <section className="border-mist bg-paper rounded-card border px-8 py-16 text-center">
      {isFiltered ? (
        <>
          <h2 className="font-serif text-h3 mb-3">Nothing matches these filters.</h2>
          <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
            Loosen the status or widen the date range.
          </p>
          <Link href={clearAllHref} className="text-ink text-body-sm underline underline-offset-4">
            Clear filters
          </Link>
        </>
      ) : (
        <>
          <h2 className="font-serif text-h3 mb-3">You haven't ordered yet.</h2>
          <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
            When you do, every order lives here — track the shipment, leave a review, buy again.
          </p>
          <Link href="/" className="text-ink text-body-sm underline underline-offset-4">
            Wander the haat
          </Link>
        </>
      )}
    </section>
  );
}

function StatusPill({ status }: { status: string }) {
  const label = status.replace(/_/g, " ");
  const className =
    status === "delivered"
      ? "bg-sage-l text-sage"
      : status === "shipped" || status === "processing"
        ? "bg-indigo-l text-indigo"
        : status === "cancelled" || status === "refunded"
          ? "bg-amber-l text-amber"
          : "bg-mist text-stone";
  return (
    <span
      className={`${className} text-caption inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-medium uppercase tracking-[0.5px]`}
    >
      {label}
    </span>
  );
}
