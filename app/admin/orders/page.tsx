import { desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Orders — Admin" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

type StatusFilter =
  | "all"
  | "pending"
  | "paid"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded";

/**
 * /admin/orders — Plan P6.C007.
 *
 * Searchable order browser. Filters by status + date range + a
 * free-text search across order number / buyer email. Click a row
 * to /admin/orders/[orderNumber] for the manual-intervention
 * surface.
 */
export default async function AdminOrdersPage({ searchParams }: { searchParams: SearchParams }) {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/orders");
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const status = isStatusFilter(raw.status) ? raw.status : "all";
  const from = typeof raw.from === "string" ? raw.from : "";
  const to = typeof raw.to === "string" ? raw.to : "";

  const conditions = [];
  if (q.length > 0) {
    conditions.push(or(ilike(orders.orderNumber, `%${q}%`), ilike(orders.buyerEmail, `%${q}%`)));
  }
  if (status !== "all") conditions.push(eq(orders.status, status));
  if (from) {
    const fromDate = new Date(from);
    if (!Number.isNaN(fromDate.getTime())) conditions.push(gte(orders.placedAt, fromDate));
  }
  if (to) {
    const toDate = new Date(to);
    if (!Number.isNaN(toDate.getTime())) conditions.push(lte(orders.placedAt, toDate));
  }

  const where = conditions.length > 0 ? sql.join(conditions, sql` AND `) : undefined;

  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      buyerEmail: orders.buyerEmail,
      totalMinor: orders.totalMinor,
      currency: orders.currency,
      placedAt: orders.placedAt,
      isSample: orders.isSample,
    })
    .from(orders)
    .where(where)
    .orderBy(desc(orders.placedAt))
    .limit(200);

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-serif text-h1">Orders</h1>
        <span className="text-body-sm text-stone">{rows.length} shown</span>
      </header>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input type="hidden" name="status" value={status === "all" ? "" : status} />
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Order number or buyer email…"
          aria-label="Search orders"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full max-w-md rounded-card border px-3 py-2 outline-none"
        />
        <input
          type="date"
          name="from"
          defaultValue={from}
          aria-label="From date"
          className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-2 py-1.5 outline-none"
        />
        <span className="text-stone text-body-sm">→</span>
        <input
          type="date"
          name="to"
          defaultValue={to}
          aria-label="To date"
          className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-2 py-1.5 outline-none"
        />
        <button
          type="submit"
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-4 py-2 transition-colors"
        >
          Filter
        </button>
      </form>

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Status">
        {(
          [
            "all",
            "pending",
            "paid",
            "processing",
            "shipped",
            "delivered",
            "cancelled",
            "refunded",
          ] as const
        ).map((s) => (
          <Link
            key={s}
            href={s === "all" ? "/admin/orders" : `/admin/orders?status=${s}`}
            className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
              status === s
                ? "bg-ink text-paper border-ink"
                : "border-mist bg-paper text-ink hover:border-ink"
            }`}
          >
            {labelFor(s)}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No orders match."
            description="Loosen the filter, try a different date range, or clear the search box."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/admin/orders/${r.orderNumber}`}
                  className="hover:bg-bone/40 flex flex-col gap-2 p-4 md:flex-row md:items-baseline md:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="font-mono text-body text-ink">{r.orderNumber}</h2>
                      <StatusPill status={r.status} />
                      {r.isSample && (
                        <span className="bg-indigo/15 text-indigo border-indigo/40 text-caption rounded-full border px-2 py-0.5">
                          Sample
                        </span>
                      )}
                    </div>
                    <p className="text-body-sm text-stone font-mono mt-1">{r.buyerEmail}</p>
                  </div>
                  <div className="text-end">
                    <p className="font-serif text-h4 tabular-nums">
                      {formatCurrency(r.totalMinor, r.currency, { fromMinor: true })}
                    </p>
                    <p className="text-caption text-stone">{formatDate(r.placedAt)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function isStatusFilter(v: string | string[] | undefined): v is StatusFilter {
  return (
    v === "all" ||
    v === "pending" ||
    v === "paid" ||
    v === "processing" ||
    v === "shipped" ||
    v === "delivered" ||
    v === "cancelled" ||
    v === "refunded"
  );
}

function labelFor(s: StatusFilter): string {
  if (s === "all") return "All";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function StatusPill({
  status,
}: {
  status: "pending" | "paid" | "processing" | "shipped" | "delivered" | "cancelled" | "refunded";
}) {
  const map: Record<typeof status, { label: string; classes: string }> = {
    pending: { label: "Pending", classes: "bg-stone/15 text-stone" },
    paid: { label: "Paid", classes: "bg-sage/15 text-sage" },
    processing: { label: "Processing", classes: "bg-amber/15 text-amber" },
    shipped: { label: "Shipped", classes: "bg-indigo/15 text-indigo" },
    delivered: { label: "Delivered", classes: "bg-sage text-paper" },
    cancelled: { label: "Cancelled", classes: "bg-madder/15 text-madder" },
    refunded: { label: "Refunded", classes: "bg-mist/40 text-stone" },
  };
  const { label, classes } = map[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}
