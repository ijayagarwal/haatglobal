import { and, desc, gte, inArray, isNotNull, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { loadAdminQueueCounts } from "@/lib/admin/nav-counts";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { escrowHolds, orders, products, sellers, users } from "@/lib/db/schema";
import { HardcodedFxProvider } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { foreignMinorToInrMinor } from "@/lib/payouts/batch-pure";

export const metadata = { title: "Admin · Dashboard" };

const PAID = ["paid", "processing", "shipped", "delivered"] as const;
const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /admin — what needs doing, how the marketplace is trading, and the way to
 * every queue. Money is shown in INR (buyer-currency totals converted at the
 * reference FX sheet, so they're close, not to the paisa).
 */
export default async function AdminDashboardPage() {
  const admin = await requireAdmin("/admin");
  const now = Date.now();
  const since = (days: number) => new Date(now - days * 86_400_000);
  const fx = await new HardcodedFxProvider().getRates();
  const toInr = (minor: number, currency: string) => {
    try {
      return foreignMinorToInrMinor(minor, currency as Currency, fx);
    } catch {
      return 0;
    }
  };

  const [counts, orderAgg, signups, liveProducts, liveSellers, margin, recent] = await Promise.all([
    loadAdminQueueCounts(),
    db
      .select({
        currency: orders.currency,
        d1: sql<number>`COALESCE(SUM(${orders.totalMinor}) FILTER (WHERE ${orders.placedAt} >= ${since(1)}), 0)::bigint`,
        d7: sql<number>`COALESCE(SUM(${orders.totalMinor}) FILTER (WHERE ${orders.placedAt} >= ${since(7)}), 0)::bigint`,
        d30: sql<number>`COALESCE(SUM(${orders.totalMinor}), 0)::bigint`,
        n1: sql<number>`COUNT(*) FILTER (WHERE ${orders.placedAt} >= ${since(1)})::int`,
        n7: sql<number>`COUNT(*) FILTER (WHERE ${orders.placedAt} >= ${since(7)})::int`,
        n30: sql<number>`COUNT(*)::int`,
        disc30: sql<number>`COALESCE(SUM(${orders.discountMinor}), 0)::bigint`,
      })
      .from(orders)
      .where(and(gte(orders.placedAt, since(30)), inArray(orders.status, [...PAID])))
      .groupBy(orders.currency),
    db
      .select({
        d7: sql<number>`COUNT(*) FILTER (WHERE ${users.createdAt} >= ${since(7)})::int`,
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
        goodsList: sql<number>`COALESCE(SUM(${escrowHolds.goodsListInrMinor}), 0)::bigint`,
        goodsSeller: sql<number>`COALESCE(SUM(${escrowHolds.goodsSellerInrMinor}), 0)::bigint`,
        commissions: sql<number>`COALESCE((SELECT SUM(e.amount_inr_minor) FROM ambassador_earnings e WHERE e.kind = 'commission' AND e.status <> 'reversed' AND e.created_at >= ${since(30)}), 0)::bigint`,
      })
      .from(escrowHolds)
      .where(
        and(
          gte(escrowHolds.heldAt, since(30)),
          sql`${escrowHolds.pricingModel} = 'seller_price'`,
          sql`${escrowHolds.status} <> 'refunded'`,
        ),
      )
      .catch(() => [{ goodsList: 0, goodsSeller: 0, commissions: 0 }]),
    db
      .select({
        orderNumber: orders.orderNumber,
        status: orders.status,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
        placedAt: orders.placedAt,
        country: sql<string>`${orders.shipTo}->>'country'`,
      })
      .from(orders)
      .orderBy(desc(orders.placedAt))
      .limit(8),
  ]);

  const sum = (pick: (r: (typeof orderAgg)[number]) => number, money = true) =>
    orderAgg.reduce(
      (s, r) => s + (money ? toInr(Number(pick(r)), r.currency) : Number(pick(r))),
      0,
    );
  const gmv = { d1: sum((r) => r.d1), d7: sum((r) => r.d7), d30: sum((r) => r.d30) };
  const ordersN = {
    d1: sum((r) => r.n1, false),
    d7: sum((r) => r.n7, false),
    d30: sum((r) => r.n30, false),
  };
  const discounts30 = sum((r) => r.disc30);
  const m = margin[0] ?? { goodsList: 0, goodsSeller: 0, commissions: 0 };
  const grossMargin = Number(m.goodsList) - Number(m.goodsSeller);

  const queues: Array<{ label: string; n: number | null; href: string; hint: string }> = [
    {
      label: "Sellers to verify",
      n: counts.sellersToVerify,
      href: "/admin/sellers?status=pending",
      hint: "Can't publish until approved",
    },
    {
      label: "Payouts ready",
      n: counts.payoutsReady,
      href: "/admin/payouts",
      hint: "Sellers owed money now",
    },
    {
      label: "Refunds to decide",
      n: counts.refundsOpen,
      href: "/admin/refunds",
      hint: "Pending or contested",
    },
    {
      label: "Support tickets",
      n: counts.supportOpen,
      href: "/admin/support",
      hint: "Open or in progress",
    },
    {
      label: "Listings in review",
      n: counts.listingsInReview,
      href: "/admin/listings/review",
      hint: "Flagged or taken down",
    },
    {
      label: "GI claims",
      n: counts.giClaims,
      href: "/admin/gi-claims",
      hint: "Verify against the registry",
    },
    {
      label: "Ambassador applications",
      n: counts.ambassadorApplications,
      href: "/admin/ambassadors",
      hint: "Waiting for a decision",
    },
    {
      label: "Ambassador payouts due",
      n: counts.ambassadorPayoutsDue,
      href: "/admin/ambassadors/payouts",
      hint: "Above the minimum",
    },
    {
      label: "Shelf proposals",
      n: counts.taxonomyProposals,
      href: "/admin/categories",
      hint: "Sellers' category ideas",
    },
    {
      label: "First Hundred",
      n: counts.foundingNew,
      href: "/admin/first-hundred",
      hint: "New applications",
    },
  ];
  const urgent = queues.filter((q) => (q.n ?? 0) > 0);
  const firstName = admin.name?.split(/\s+/)[0];

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">
          {new Date().toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </p>
        <h1 className="font-serif text-h1 mt-1">
          {firstName ? `Hello, ${firstName}.` : "Dashboard"}
        </h1>
        <p className="text-body-sm text-stone mt-1">
          {urgent.length === 0
            ? "Every queue is clear."
            : `${urgent.length} queue${urgent.length === 1 ? " needs" : "s need"} attention.`}
        </p>
      </header>

      <section>
        <h2 className="font-serif text-h3 mb-3">Needs attention</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {queues.map((q) => (
            <Link
              key={q.label}
              href={q.href}
              className={`rounded-card border p-4 transition-colors ${
                (q.n ?? 0) > 0
                  ? "border-amber bg-amber-l/40 hover:bg-amber-l"
                  : "border-mist bg-paper hover:border-ink"
              }`}
            >
              <p className="text-label text-stone uppercase tracking-[1.2px]">{q.label}</p>
              <p
                className={`font-serif text-h2 tabular-nums ${(q.n ?? 0) > 0 ? "text-amber" : "text-ink"}`}
              >
                {q.n ?? "—"}
              </p>
              <p className="text-caption text-stone">{q.hint}</p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-3">Trading</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <p className="text-label text-stone uppercase tracking-[1.2px]">GMV (paid orders)</p>
            <p className="font-serif text-h2 tabular-nums">{inr(gmv.d30)}</p>
            <p className="text-caption text-stone">
              30 days · {inr(gmv.d7)} in 7 · {inr(gmv.d1)} today
            </p>
          </Card>
          <Card>
            <p className="text-label text-stone uppercase tracking-[1.2px]">Orders</p>
            <p className="font-serif text-h2 tabular-nums">{ordersN.d30}</p>
            <p className="text-caption text-stone">
              30 days · {ordersN.d7} in 7 · {ordersN.d1} today · AOV{" "}
              {ordersN.d30 > 0 ? inr(Math.round(gmv.d30 / ordersN.d30)) : "—"}
            </p>
          </Card>
          <Card>
            <p className="text-label text-stone uppercase tracking-[1.2px]">New accounts</p>
            <p className="font-serif text-h2 tabular-nums">{signups[0]?.d30 ?? 0}</p>
            <p className="text-caption text-stone">30 days · {signups[0]?.d7 ?? 0} in 7</p>
          </Card>
          <Card>
            <p className="text-label text-stone uppercase tracking-[1.2px]">Live catalogue</p>
            <p className="font-serif text-h2 tabular-nums">{liveProducts[0]?.n ?? 0}</p>
            <p className="text-caption text-stone">
              pieces from {liveSellers[0]?.n ?? 0} approved sellers
            </p>
          </Card>
        </div>
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-1">Margin · last 30 days</h2>
        <p className="text-caption text-stone mb-3">
          Orders under the seller-price model, excluding refunds. Before payment fees.{" "}
          <Link href="/admin/settings" className="underline underline-offset-4">
            Economics →
          </Link>
        </p>
        <Card>
          <dl className="text-body-sm grid gap-3 sm:grid-cols-5">
            <Metric label="Goods sold (list)" value={inr(Number(m.goodsList))} />
            <Metric label="Paid to sellers" value={inr(Number(m.goodsSeller))} />
            <Metric label="Ambassador commissions" value={`− ${inr(Number(m.commissions))}`} />
            <Metric label="Discounts given" value={`− ${inr(discounts30)}`} />
            <Metric
              label="haat keeps"
              value={inr(grossMargin - Number(m.commissions) - discounts30)}
              strong
            />
          </dl>
        </Card>
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-serif text-h3">Latest orders</h2>
          <Link href="/admin/orders" className="text-body-sm underline underline-offset-4">
            All orders
          </Link>
        </div>
        <Card inset="none">
          {recent.length === 0 ? (
            <p className="text-body-sm text-stone p-4">No orders yet.</p>
          ) : (
            <ul className="divide-mist divide-y">
              {recent.map((o) => (
                <li key={o.orderNumber}>
                  <Link
                    href={`/admin/orders/${o.orderNumber}`}
                    className="hover:bg-bone/40 flex flex-wrap items-baseline justify-between gap-2 p-3 text-body-sm"
                  >
                    <span className="font-mono">{o.orderNumber}</span>
                    <span className="text-stone">
                      {o.status} · {o.country ?? "—"} · {formatDate(o.placedAt)}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(o.totalMinor, o.currency, { fromMinor: true })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-3">Shortcuts</h2>
        <div className="flex flex-wrap gap-2">
          {[
            { href: "/admin/payouts", label: "Pay sellers" },
            { href: "/admin/products?issue=no_weight", label: "Listings missing weight" },
            { href: "/admin/offers", label: "Create a discount code" },
            { href: "/admin/settings/shipping", label: "Edit shipping rates" },
            { href: "/admin/homepage", label: "Edit the homepage" },
            { href: "/admin/system", label: "Run jobs" },
          ].map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="border-mist bg-paper hover:border-ink rounded-full border px-3 py-1.5 text-body-sm"
            >
              {s.label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <dt className="text-caption text-stone">{label}</dt>
      <dd className={`tabular-nums ${strong ? "font-serif text-h3 text-ink" : "text-ink"}`}>
        {value}
      </dd>
    </div>
  );
}
