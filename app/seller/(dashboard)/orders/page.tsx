import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, orders, sellers, shipments } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Orders" };

const TABS = ["to-pack", "shipped", "delivered", "issues", "all"] as const;
type TabKey = (typeof TABS)[number];

const TAB_LABELS: Record<TabKey, string> = {
  "to-pack": "To pack",
  shipped: "Shipped",
  delivered: "Delivered",
  issues: "Issues",
  all: "All",
};

const PACK_PENDING = ["pending_pack"] as const;
const SHIPPED_IN_FLIGHT = ["packed", "shipped", "in_transit", "out_for_delivery"] as const;
const DELIVERED = ["delivered"] as const;
const ISSUE = ["exception", "cancelled"] as const;

/**
 * /seller/orders — Build Spec §10 S-04, Plan P4.C041.
 *
 * Lists every order containing this seller's lines, newest first.
 * Tab strip across the top filters by per-seller shipment status so
 * the seller's daily rhythm is "pack the ones in the To-pack tab,
 * everything else is informational."
 *
 * Pill colour mirrors the global status palette: pending_pack →
 * amber, in-flight → indigo, delivered → sage, exception → madder.
 *
 * The detail page (P4.C042) is rendered as a separate route; each
 * row is a Link, not a Sheet trigger — clean URLs, browser back/
 * forward, and Server-Components-first data fetch all work without
 * client-side router gymnastics.
 */
export default async function SellerOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const tab = normaliseTab(sp.tab);

  const profile = await requireSeller("/seller/orders");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return (
      <div>
        <h1 className="font-serif text-h1 mb-6">Orders</h1>
        <Card>
          <EmptyState
            title="Finish your signup first."
            description="The seller dashboard expects a completed seller profile."
          />
        </Card>
      </div>
    );
  }

  const counts = await loadTabCounts(seller.id);
  const rows = await loadOrderRows(seller.id, tab);

  return (
    <div>
      <h1 className="font-serif text-h1 mb-1">Orders</h1>
      <p className="text-body text-stone mb-6">
        Pack, print labels, and ship — start from To pack and work down.
      </p>

      <nav aria-label="Order status tabs" className="border-mist mb-6 flex gap-1 border-b">
        {TABS.map((key) => {
          const active = key === tab;
          const count = counts[key];
          return (
            <Link
              key={key}
              href={key === "all" ? "/seller/orders" : `/seller/orders?tab=${key}`}
              aria-current={active ? "page" : undefined}
              className={`text-body-sm relative px-3 py-2 font-medium transition-colors ${
                active ? "text-ink" : "text-stone hover:text-ink"
              }`}
            >
              <span>{TAB_LABELS[key]}</span>
              {count > 0 && (
                <span
                  className={`ms-2 inline-flex min-w-[1.5rem] items-center justify-center rounded-pill px-1.5 py-0.5 text-caption ${
                    key === "to-pack"
                      ? "bg-amber-l text-amber"
                      : key === "issues"
                        ? "bg-madder-l text-madder"
                        : "bg-bone-d text-stone"
                  }`}
                >
                  {count}
                </span>
              )}
              {active && (
                <span
                  aria-hidden
                  className="bg-ink absolute inset-x-0 -bottom-px h-[2px] rounded-t-pill"
                />
              )}
            </Link>
          );
        })}
      </nav>

      {rows.length === 0 ? (
        <Card>
          <EmptyState title={emptyTitleFor(tab)} description={emptyDescriptionFor(tab)} />
        </Card>
      ) : (
        <div className="border-mist bg-paper rounded-card overflow-hidden border">
          <table className="text-body-sm w-full">
            <thead className="bg-bone-d text-caption text-stone uppercase tracking-[1.5px]">
              <tr>
                <th className="px-4 py-3 text-start">Order</th>
                <th className="px-4 py-3 text-start">Placed</th>
                <th className="px-4 py-3 text-start">Ship to</th>
                <th className="px-4 py-3 text-start">Items</th>
                <th className="px-4 py-3 text-end">Your total</th>
                <th className="px-4 py-3 text-start">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.orderId}
                  className="border-mist hover:bg-bone-d/40 border-t transition-colors"
                >
                  <td className="px-4 py-3 font-mono">
                    <Link
                      href={`/seller/orders/${r.orderNumber}`}
                      className="hover:text-indigo underline-offset-2 hover:underline"
                    >
                      {r.orderNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{formatDate(r.placedAt)}</td>
                  <td className="px-4 py-3">{r.buyerCountry ?? "—"}</td>
                  <td className="px-4 py-3 tabular-nums">{r.itemCount}</td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    {formatCurrency(Number(r.sellerSubtotalMinor), r.currency, {
                      fromMinor: true,
                    })}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={r.shipmentStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function normaliseTab(raw: string | undefined): TabKey {
  if (!raw) return "all";
  return (TABS as readonly string[]).includes(raw) ? (raw as TabKey) : "all";
}

async function loadTabCounts(sellerId: string): Promise<Record<TabKey, number>> {
  // One SQL trip — group by per-seller shipment status, then bucket in JS.
  const grouped = await db
    .select({
      status: shipments.status,
      orderCount: sql<number>`COUNT(DISTINCT ${orders.id})::int`,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .leftJoin(shipments, and(eq(shipments.orderId, orders.id), eq(shipments.sellerId, sellerId)))
    .where(eq(orderItems.sellerId, sellerId))
    .groupBy(shipments.status);

  const counts: Record<TabKey, number> = {
    "to-pack": 0,
    shipped: 0,
    delivered: 0,
    issues: 0,
    all: 0,
  };
  for (const row of grouped) {
    const n = Number(row.orderCount);
    counts.all += n;
    if (row.status === null || (PACK_PENDING as readonly string[]).includes(row.status)) {
      counts["to-pack"] += n;
    } else if ((SHIPPED_IN_FLIGHT as readonly string[]).includes(row.status)) {
      counts.shipped += n;
    } else if ((DELIVERED as readonly string[]).includes(row.status)) {
      counts.delivered += n;
    } else if ((ISSUE as readonly string[]).includes(row.status)) {
      counts.issues += n;
    }
  }
  return counts;
}

async function loadOrderRows(sellerId: string, tab: TabKey) {
  const base = db
    .select({
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      placedAt: orders.placedAt,
      buyerCountry: sql<string>`${orders.shipTo}->>'country'`,
      currency: orders.currency,
      shipmentStatus: shipments.status,
      shipmentEtaFrom: shipments.etaBusinessDaysFrom,
      shipmentEtaTo: shipments.etaBusinessDaysTo,
      sellerSubtotalMinor: sql<number>`SUM(${orderItems.lineSubtotalMinor})::bigint`,
      itemCount: sql<number>`SUM(${orderItems.qty})::int`,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .leftJoin(shipments, and(eq(shipments.orderId, orders.id), eq(shipments.sellerId, sellerId)));

  const tabFilter = (() => {
    switch (tab) {
      case "to-pack":
        return or(isNull(shipments.status), inArray(shipments.status, [...PACK_PENDING]));
      case "shipped":
        return inArray(shipments.status, [...SHIPPED_IN_FLIGHT]);
      case "delivered":
        return inArray(shipments.status, [...DELIVERED]);
      case "issues":
        return inArray(shipments.status, [...ISSUE]);
      case "all":
        return undefined;
    }
  })();

  return base
    .where(
      tabFilter
        ? and(eq(orderItems.sellerId, sellerId), tabFilter)
        : eq(orderItems.sellerId, sellerId),
    )
    .groupBy(
      orders.id,
      orders.orderNumber,
      orders.placedAt,
      orders.shipTo,
      orders.currency,
      shipments.status,
      shipments.etaBusinessDaysFrom,
      shipments.etaBusinessDaysTo,
    )
    .orderBy(desc(orders.placedAt));
}

function emptyTitleFor(tab: TabKey): string {
  switch (tab) {
    case "to-pack":
      return "Nothing to pack right now.";
    case "shipped":
      return "Nothing in flight.";
    case "delivered":
      return "No deliveries yet.";
    case "issues":
      return "No issues — that's the goal.";
    case "all":
      return "No orders yet — that's about to change.";
  }
}

function emptyDescriptionFor(tab: TabKey): string {
  switch (tab) {
    case "to-pack":
      return "When a new order arrives, it'll land here first.";
    case "shipped":
      return "Once you mark an order packed, you'll see it here.";
    case "delivered":
      return "Delivered orders accumulate here over time.";
    case "issues":
      return "Cancellations or exceptions surface here when they happen.";
    case "all":
      return "When a buyer places an order, you'll pack, print a label, and ship — all from here.";
  }
}

function StatusPill({ status }: { status: string | null }) {
  if (!status) {
    return (
      <span className="text-caption bg-amber-l text-amber inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-medium uppercase tracking-[0.5px]">
        Pending pack
      </span>
    );
  }
  const label = status.replace(/_/g, " ");
  const isDelivered = status === "delivered";
  const isIssue = status === "exception" || status === "cancelled";
  const isInFlight =
    status === "packed" ||
    status === "shipped" ||
    status === "in_transit" ||
    status === "out_for_delivery";
  const className = isDelivered
    ? "bg-sage-l text-sage"
    : isIssue
      ? "bg-madder-l text-madder"
      : isInFlight
        ? "bg-indigo-l text-indigo"
        : "bg-amber-l text-amber";
  return (
    <span
      className={`${className} text-caption inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-medium uppercase tracking-[0.5px]`}
    >
      {label}
    </span>
  );
}
