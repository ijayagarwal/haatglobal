import { and, gte, lt, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { db } from "@/lib/db/client";
import { orders, refundRequests, supportTickets, taxLedger, users } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";

export const metadata = { title: "Admin · Today" };

/**
 * /admin — "Today" dashboard. Plan P4.C089.
 *
 * One-glance snapshot of how today's going: orders + GMV +
 * signups + AI cost + refund-queue depth. Every tile is a single
 * aggregate query — page load stays sub-200ms even when the
 * tables are warm.
 *
 * AI cost is BACKLOG (needs a `ai_calls` table or a Langfuse
 * webhook) — for MVP we show "—" with a tooltip-style caption so
 * the layout's honest about what we don't yet measure.
 *
 * Sentry "errors today" is similarly BACKLOG (needs the Sentry
 * GraphQL API). The placeholder card surfaces the work item so
 * we don't pretend a number we don't have.
 */
export default async function AdminTodayPage() {
  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfTomorrow = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

  const [ordersAgg, signupsAgg, refundsPending, tcsAgg, supportOpen] = await Promise.all([
    db
      .select({
        count: sql<number>`COUNT(*)::int`,
        gmvByCurrency: sql<Array<{ currency: string; total: number }>>`
          COALESCE(
            jsonb_agg(
              jsonb_build_object('currency', ${orders.currency}, 'total', total_minor)
            ) FILTER (WHERE ${orders.id} IS NOT NULL),
            '[]'::jsonb
          )
        `,
      })
      .from(orders)
      .where(and(gte(orders.placedAt, startOfDay), lt(orders.placedAt, startOfTomorrow))),
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(users)
      .where(and(gte(users.createdAt, startOfDay), lt(users.createdAt, startOfTomorrow))),
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(refundRequests)
      .where(sql`${refundRequests.status} IN ('pending', 'contested')`),
    db
      .select({
        taxableInrMinor: sql<number>`COALESCE(SUM(${taxLedger.taxableInrMinor}), 0)::bigint`,
        tcsInrMinor: sql<number>`COALESCE(SUM(${taxLedger.tcsInrMinor}), 0)::bigint`,
      })
      .from(taxLedger)
      .where(and(gte(taxLedger.accruedAt, startOfDay), lt(taxLedger.accruedAt, startOfTomorrow))),
    // P6.C071 — open support tickets (open + in_progress) so the
    // morning glance includes the inbox depth alongside refunds.
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(supportTickets)
      .where(sql`${supportTickets.status} IN ('open', 'in_progress')`),
  ]);

  const todayOrders = ordersAgg[0]?.count ?? 0;
  const todaySignups = signupsAgg[0]?.count ?? 0;
  const todayQueueDepth = refundsPending[0]?.count ?? 0;
  const todayTaxable = Number(tcsAgg[0]?.taxableInrMinor ?? 0);
  const todayTcs = Number(tcsAgg[0]?.tcsInrMinor ?? 0);
  const todaySupportOpen = supportOpen[0]?.count ?? 0;
  const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Today</p>
        <h1 className="font-serif text-h1 mt-1">
          {now.toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          Five-tile snapshot of how the marketplace is doing right now. Read it once in the morning
          + once before signing off — anything red is a thing to chase.
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <Tile label="Orders today" value={todayOrders} />
        </Card>
        <Card>
          <Tile label="Signups today" value={todaySignups} />
        </Card>
        <Card>
          <Tile
            label="Refund queue"
            value={todayQueueDepth}
            href={todayQueueDepth > 0 ? "/admin/refunds" : undefined}
            tone={todayQueueDepth > 0 ? "amber" : undefined}
          />
        </Card>
        <Card>
          <Tile label="Supply value (INR)" value={inr(todayTaxable)} />
        </Card>
        <Card>
          <Tile label="TCS accrued (INR)" value={inr(todayTcs)} />
        </Card>
        <Card>
          <Tile
            label="Support inbox"
            value={todaySupportOpen}
            href={todaySupportOpen > 0 ? "/admin/support" : undefined}
            tone={todaySupportOpen > 0 ? "amber" : undefined}
          />
        </Card>
        <Card>
          <Tile label="AI cost · today" value="—" hint="Langfuse rollup lands post-launch" />
        </Card>
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-3">Queues</h2>
        <ul className="grid gap-2 md:grid-cols-2">
          <li>
            <Link
              href="/admin/listings/review"
              className="text-body underline-offset-4 hover:underline"
            >
              Listings — review queue →
            </Link>
          </li>
          <li>
            <Link href="/admin/sellers" className="text-body underline-offset-4 hover:underline">
              Sellers — tier + suspend →
            </Link>
          </li>
          <li>
            <Link href="/admin/users" className="text-body underline-offset-4 hover:underline">
              Users — GDPR + search →
            </Link>
          </li>
          <li>
            <Link href="/admin/refunds" className="text-body underline-offset-4 hover:underline">
              Refunds — disputes →
            </Link>
          </li>
          <li>
            <Link href="/admin/support" className="text-body underline-offset-4 hover:underline">
              Support — tickets →
            </Link>
          </li>
          <li>
            <Link href="/admin/tax" className="text-body underline-offset-4 hover:underline">
              Tax — GSTR-8 →
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

function Tile({
  label,
  value,
  href,
  tone,
  hint,
}: {
  label: string;
  value: string | number;
  href?: string;
  tone?: "amber";
  hint?: string;
}) {
  const valueClass = `font-serif text-h2 tabular-nums mt-1 ${
    tone === "amber" ? "text-amber" : "text-ink"
  }`;
  const body = (
    <>
      <p className="text-label text-stone uppercase tracking-[1.5px]">{label}</p>
      <p className={valueClass}>{value}</p>
      {hint && <p className="text-caption text-stone mt-1">{hint}</p>}
    </>
  );
  if (href) {
    return (
      <Link href={href} className="block hover:opacity-80">
        {body}
      </Link>
    );
  }
  return <div>{body}</div>;
}
