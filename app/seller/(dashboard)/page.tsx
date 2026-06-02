import Link from "next/link";
import { AttentionList } from "@/components/seller/AttentionList";
import { MetricTile } from "@/components/seller/MetricTile";
import { type RecentOrderRow, RecentOrdersTable } from "@/components/seller/RecentOrdersTable";
import { TierProgressBanner } from "@/components/seller/TierProgressBanner";
import { Card } from "@/components/ui/Card";
import { requireSeller } from "@/lib/auth/session";
import { formatCurrency } from "@/lib/i18n/format";
import { getSampleStatsForSeller } from "@/lib/samples/stats";
import { getAttentionItems } from "@/lib/seller/attention";
import { getDashboardMetrics, metricSubtitles } from "@/lib/seller/metrics";
import { getSellerByUserId } from "@/lib/seller/onboarding";

export const metadata = { title: "Seller dashboard" };

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * Seller dashboard home — Design System v2 §10 S-02.
 *
 * Real reads:
 *   • Metric tiles    — getDashboardMetrics(seller) + metricSubtitles
 *   • Attention cards — getAttentionItems(seller); today only stale-story
 *                       runs against real data (orders/reviews tables land
 *                       in P3+/P5+).
 *   • Recent orders   — empty array today; <RecentOrdersTable> handles
 *                       both empty and populated rendering, so wiring the
 *                       orders read in P3.C056-060 is a one-line change.
 */
export default async function SellerDashboardPage() {
  const profile = await requireSeller("/seller");
  const seller = await getSellerByUserId(profile.id);
  const firstName = profile.name?.split(" ")[0];

  const metrics = getDashboardMetrics(seller);
  const subs = metricSubtitles(metrics);
  const attention = seller ? await getAttentionItems(seller) : [];
  const recentOrders: RecentOrderRow[] = []; // wired in P3.C056-060

  // B2B sample-to-order stats — only surface for trade-tier
  // sellers (they're the only ones who can receive sample orders).
  const sampleStats = seller?.tier === "trade" ? await getSampleStatsForSeller(seller.id) : null;

  return (
    <div>
      {/* Greeting strip */}
      <div className="mb-8">
        <h1 className="font-serif text-[28px] tracking-[-0.5px]">
          {greeting()}
          {firstName ? `, ${firstName}.` : "."}
        </h1>
        <p className="text-body-sm text-stone mt-1">
          {metrics.totalOrders === 0
            ? "Your shop is live. Add your first product to start receiving orders."
            : `${metrics.totalOrders} ${
                metrics.totalOrders === 1 ? "order" : "orders"
              } all time · keep it going.`}
        </p>
      </div>

      {/* Metric tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricTile
          value={metrics.ordersThisWeek}
          label="Orders this week"
          sub={subs.ordersThisWeek ?? undefined}
        />
        <MetricTile
          value={formatCurrency(metrics.gmvThisMonthInr, "INR", { hideDecimals: true })}
          label="GMV this month"
          sub={subs.gmvThisMonth ?? undefined}
        />
        <MetricTile
          value={formatCurrency(metrics.pendingPayoutInr, "INR", { hideDecimals: true })}
          label="Pending payout"
          sub={subs.pendingPayout ?? undefined}
        />
        <MetricTile
          value={metrics.avgRating !== null ? `${metrics.avgRating.toFixed(1)} ★` : "—"}
          label="Average rating"
          sub={subs.avgRating ?? undefined}
        />
      </div>

      {/* Needs your attention */}
      <section className="mt-12">
        <h2 className="font-serif text-h3 mb-4">Needs your attention</h2>
        <AttentionList items={attention} />
      </section>

      {/* B2B sample-to-order stats (trade-tier sellers only) */}
      {sampleStats && sampleStats.sent > 0 && (
        <section className="mt-12">
          <h2 className="font-serif text-h3 mb-4">B2B samples</h2>
          <Card>
            <div className="grid grid-cols-3 gap-6">
              <div>
                <p className="text-label text-stone uppercase tracking-[1.5px]">Samples sent</p>
                <p className="font-serif text-h3 mt-1">{sampleStats.sent}</p>
              </div>
              <div>
                <p className="text-label text-stone uppercase tracking-[1.5px]">Converted</p>
                <p className="font-serif text-h3 mt-1">{sampleStats.converted}</p>
              </div>
              <div>
                <p className="text-label text-stone uppercase tracking-[1.5px]">Conversion rate</p>
                <p className="font-serif text-h3 mt-1">
                  {sampleStats.conversionRate != null
                    ? `${Math.round(sampleStats.conversionRate * 100)}%`
                    : "—"}
                </p>
              </div>
            </div>
            <p className="text-caption text-stone mt-3">
              A buyer counts as converted when they place any non-sample order from your shop after
              receiving a sample.
            </p>
          </Card>
        </section>
      )}

      {/* Recent orders */}
      <section className="mt-12">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-serif text-h3">Recent orders</h2>
          <Link href="/seller/orders" className="text-body-sm text-stone hover:text-ink">
            View all →
          </Link>
        </div>
        <RecentOrdersTable rows={recentOrders} />
      </section>

      {/* Tier progress */}
      <TierProgressBanner tier={seller?.tier ?? "new"} totalOrders={metrics.totalOrders} />
    </div>
  );
}
