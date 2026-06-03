import { eq } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import {
  loadAnalyticsOverview,
  loadProductBreakdown,
  type ProductAnalyticsRow,
} from "@/lib/seller/analytics-queries";
import {
  ANALYTICS_WINDOW_KEYS,
  type AnalyticsWindowKey,
  formatWindowDate,
  parseAnalyticsWindow,
} from "@/lib/seller/analytics-window";

export const metadata = { title: "Analytics" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /seller/analytics — Plan P5.C071-074.
 *
 * Three slabs:
 *   • Overview metrics (orders, GMV, conversion, on-time
 *     delivery, refund rate, RFQ win rate for trade-tier)
 *   • Date-range chip strip + custom date inputs
 *   • Per-product breakdown table (linkable to drill-down page)
 *
 * URL params: ?window=7d|30d|90d|custom&from=YYYY-MM-DD&to=YYYY-MM-DD
 * so the choice is back-button-safe + shareable.
 */
export default async function SellerAnalyticsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const profile = await requireSeller("/seller/analytics");
  const [seller] = await db
    .select({ id: sellers.id, tier: sellers.tier })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return (
      <div>
        <h1 className="font-serif text-h1 mb-6">Analytics</h1>
        <Card>
          <EmptyState
            title="Finish your signup first."
            description="The seller dashboard expects a completed seller profile before analytics light up."
          />
        </Card>
      </div>
    );
  }

  const raw = await searchParams;
  const window = parseAnalyticsWindow({
    window: typeof raw.window === "string" ? raw.window : undefined,
    from: typeof raw.from === "string" ? raw.from : undefined,
    to: typeof raw.to === "string" ? raw.to : undefined,
  });

  const [overview, breakdown] = await Promise.all([
    loadAnalyticsOverview({ sellerId: seller.id, start: window.start, end: window.end }),
    loadProductBreakdown({ sellerId: seller.id, start: window.start, end: window.end }),
  ]);

  const exportHref =
    window.key === "custom"
      ? `/api/v1/seller/analytics/export?window=custom&from=${formatWindowDate(window.start)}&to=${formatWindowDate(window.end)}`
      : `/api/v1/seller/analytics/export?window=${window.key}`;

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-serif text-h1 mb-1">Analytics</h1>
          <p className="text-body text-stone">
            Showing {window.label.toLowerCase()} · from {formatWindowDate(window.start)} to{" "}
            {formatWindowDate(window.end)}
          </p>
        </div>
        <a
          href={exportHref}
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper inline-flex items-center justify-center rounded-card border px-4 py-2 font-medium transition-colors"
        >
          Export CSV
        </a>
      </header>

      <nav className="mb-8 flex flex-wrap items-center gap-2" aria-label="Date range">
        {ANALYTICS_WINDOW_KEYS.filter((k) => k !== "custom").map((k) => (
          <RangeChip key={k} kind={k} active={window.key === k} />
        ))}
        <form className="ms-2 flex flex-wrap items-center gap-2" method="get">
          <input type="hidden" name="window" value="custom" />
          <input
            type="date"
            name="from"
            defaultValue={formatWindowDate(window.start)}
            className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-2 py-1.5 outline-none"
          />
          <span className="text-stone text-body-sm">→</span>
          <input
            type="date"
            name="to"
            defaultValue={formatWindowDate(window.end)}
            className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-2 py-1.5 outline-none"
          />
          <button
            type="submit"
            className="border-mist text-ink text-body-sm hover:border-ink rounded-card border px-3 py-1.5"
          >
            Apply
          </button>
        </form>
      </nav>

      <section
        className="border-mist bg-paper mb-10 grid grid-cols-2 gap-px overflow-hidden rounded-card border md:grid-cols-4"
        aria-label="Overview metrics"
      >
        <Tile label="Orders" value={overview.ordersInWindow.toLocaleString("en-US")} />
        <Tile
          label="GMV (buyer-side)"
          value={`$${(overview.gmvUsdMinorInWindow / 100).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`}
        />
        <Tile
          label="Lifetime views"
          value={overview.lifetimeViews.toLocaleString("en-US")}
          sub="All products, all time"
        />
        <Tile
          label="Conversion"
          value={pct(overview.conversionRate)}
          sub="Orders ÷ lifetime views"
        />
        <Tile
          label="On-time delivery"
          value={pct(overview.onTimeDeliveryRate)}
          sub="Delivered ≤ buyer's ETA"
        />
        <Tile label="Refund rate" value={pct(overview.refundRate)} sub="Refunds ÷ orders" />
        {seller.tier === "trade" ? (
          <Tile
            label="RFQ win rate"
            value={pct(overview.rfqWinRate)}
            sub={`${overview.rfqAccepted} accepted of ${overview.rfqTotalScored} scored`}
          />
        ) : (
          <Tile label="RFQ win rate" value="—" sub="Unlocks at the Trade tier" />
        )}
        <Tile
          label="Avg order"
          value={
            overview.ordersInWindow > 0
              ? `$${(overview.gmvUsdMinorInWindow / overview.ordersInWindow / 100).toFixed(2)}`
              : "—"
          }
        />
      </section>

      <section>
        <header className="mb-4 flex items-baseline justify-between">
          <h2 className="font-serif text-h3">Top products</h2>
          <p className="text-caption text-stone">Sorted by GMV in window, then orders.</p>
        </header>

        {breakdown.length === 0 ? (
          <Card>
            <EmptyState
              title="No published products yet."
              description="Once you publish a product, view + order analytics land here per row."
            />
          </Card>
        ) : (
          <Card inset="none">
            <div className="overflow-x-auto">
              <table className="text-body-sm w-full">
                <thead className="bg-bone-d/40 text-stone uppercase tracking-[1.5px] text-label">
                  <tr>
                    <th className="p-3 text-start">Product</th>
                    <th className="p-3 text-end">Views</th>
                    <th className="p-3 text-end">Orders</th>
                    <th className="p-3 text-end">GMV</th>
                    <th className="p-3 text-end">Conv.</th>
                  </tr>
                </thead>
                <tbody className="divide-mist divide-y">
                  {breakdown.map((row) => (
                    <ProductRow key={row.productId} row={row} window={window.key} />
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </section>
    </div>
  );
}

function RangeChip({
  kind,
  active,
}: {
  kind: Exclude<AnalyticsWindowKey, "custom">;
  active: boolean;
}) {
  const label = kind === "7d" ? "7 days" : kind === "30d" ? "30 days" : "90 days";
  return (
    <Link
      href={`/seller/analytics?window=${kind}`}
      className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
        active ? "bg-ink text-paper border-ink" : "border-mist bg-paper text-ink hover:border-ink"
      }`}
      aria-current={active ? "page" : undefined}
    >
      {label}
    </Link>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-paper p-4">
      <p className="text-label text-stone uppercase tracking-[1.5px]">{label}</p>
      <p className="font-serif text-h3 mt-1 tabular-nums">{value}</p>
      {sub && <p className="text-caption text-stone mt-1">{sub}</p>}
    </div>
  );
}

function ProductRow({ row, window }: { row: ProductAnalyticsRow; window: AnalyticsWindowKey }) {
  return (
    <tr className="hover:bg-bone/40">
      <td className="p-3">
        <Link
          href={`/seller/analytics/${row.productId}?window=${window}`}
          className="text-ink underline-offset-4 hover:underline"
        >
          {row.titleEn}
        </Link>
      </td>
      <td className="p-3 text-end tabular-nums">{row.views.toLocaleString("en-US")}</td>
      <td className="p-3 text-end tabular-nums">{row.orders.toLocaleString("en-US")}</td>
      <td className="p-3 text-end tabular-nums">
        $
        {(row.gmvUsdMinor / 100).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </td>
      <td className="p-3 text-end tabular-nums text-stone">{pct(row.conversion)}</td>
    </tr>
  );
}

function pct(v: number | null): string {
  if (v == null) return "—";
  return `${(v * 100).toFixed(1)}%`;
}
