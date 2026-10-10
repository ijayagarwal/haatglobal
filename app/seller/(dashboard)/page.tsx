import { Megaphone } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { AttentionList } from "@/components/seller/AttentionList";
import { MetricTile } from "@/components/seller/MetricTile";
import { RecentOrdersTable } from "@/components/seller/RecentOrdersTable";
import { TierProgressBanner } from "@/components/seller/TierProgressBanner";
import { Card } from "@/components/ui/Card";
import { requireSeller } from "@/lib/auth/session";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/t";
import { getSampleStatsForSeller } from "@/lib/samples/stats";
import { getAttentionItems } from "@/lib/seller/attention";
import { loadSellerOrderSnapshot } from "@/lib/seller/dashboard-data";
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
 *   • Metric tiles    — getDashboardMetrics(seller) rollups, with the
 *                       this-week / this-month numbers overridden by the
 *                       live order snapshot so they move the moment an
 *                       order lands (rollups only refresh on recompute).
 *   • Attention cards — getAttentionItems(seller).
 *   • Recent orders   — last 5 live orders via loadSellerOrderSnapshot.
 */
export default async function SellerDashboardPage() {
  const profile = await requireSeller("/seller");
  const seller = await getSellerByUserId(profile.id);
  const firstName = profile.name?.split(" ")[0];

  const metrics = getDashboardMetrics(seller);
  const [attention, orderSnapshot] = await Promise.all([
    seller ? getAttentionItems(seller) : Promise.resolve([]),
    seller
      ? loadSellerOrderSnapshot(seller.id)
      : Promise.resolve({ recentOrders: [], ordersThisWeek: 0, gmvThisMonthInrMinor: 0 }),
  ]);
  // Live order numbers win over the (lagging) seller-row rollups.
  metrics.ordersThisWeek = orderSnapshot.ordersThisWeek;
  metrics.gmvThisMonthInr = orderSnapshot.gmvThisMonthInrMinor;
  const subs = metricSubtitles(metrics);
  const recentOrders = orderSnapshot.recentOrders;

  // B2B sample-to-order stats — only surface for trade-tier
  // sellers (they're the only ones who can receive sample orders).
  const sampleStats = seller?.tier === "trade" ? await getSampleStatsForSeller(seller.id) : null;

  const awaitingApproval = Boolean(seller && !seller.adminApprovedAt);
  // A message the reviewer wrote for this seller. Until now these were
  // written into the admin panel and never left it, so a seller whose
  // application needed one small correction had no way to learn that.
  const reviewNote = seller?.reviewNoteForSeller ?? null;

  return (
    <div>
      {reviewNote && (
        <div role="status" className="border-indigo/40 bg-indigo/5 rounded-card mb-8 border p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-body text-ink font-medium">A note from the haat team</p>
            {seller?.reviewNoteForSellerAt && (
              <p className="text-caption text-stone">{formatDate(seller.reviewNoteForSellerAt)}</p>
            )}
          </div>
          <p className="text-body-sm text-ink mt-2 max-w-2xl whitespace-pre-line leading-relaxed">
            {reviewNote}
          </p>
          <p className="text-body-sm text-stone mt-3">
            Sorted it, or need a hand?{" "}
            <Link href="/help" className="text-ink underline underline-offset-4">
              Get in touch
            </Link>{" "}
            and we'll take another look.
          </p>
        </div>
      )}

      {awaitingApproval && (
        <div role="status" className="border-amber/40 bg-amber-l/30 rounded-card mb-8 border p-5">
          <p className="text-body text-ink font-medium">Your shop is under review.</p>
          <p className="text-body-sm text-stone mt-1 max-w-2xl leading-relaxed">
            We verify every new seller before listings can go live. You can add products, photos,
            and prices now — the Publish button unlocks the moment we approve your account (usually
            within 24 hours). We'll email you when it's done.
          </p>
        </div>
      )}

      {/* Greeting strip */}
      <div className="mb-8">
        <h1 className="font-serif text-[28px] tracking-[-0.5px]">
          {greeting()}
          {firstName ? `, ${firstName}.` : "."}
        </h1>
        <p className="text-body-sm text-stone mt-1">
          {/* The totalOrders rollup lags behind live orders — if the live
              snapshot shows orders, never claim the shop is waiting. */}
          {awaitingApproval
            ? "Set up your shop while we review your account — add your first product so you're ready to publish."
            : metrics.totalOrders === 0 && recentOrders.length === 0
              ? "Your shop is live. Add your first product to start receiving orders."
              : metrics.totalOrders > 0
                ? `${metrics.totalOrders} ${
                    metrics.totalOrders === 1 ? "order" : "orders"
                  } all time · keep it going.`
                : "Orders are coming in · keep it going."}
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
          value={formatCurrency(metrics.gmvThisMonthInr, "INR", { fromMinor: true })}
          label="GMV this month"
          sub={subs.gmvThisMonth ?? undefined}
        />
        <MetricTile
          value={formatCurrency(metrics.pendingPayoutInr, "INR", { fromMinor: true })}
          label="Pending payout"
          sub={subs.pendingPayout ?? undefined}
        />
        <MetricTile
          value={metrics.avgRating !== null ? `${metrics.avgRating.toFixed(1)} ★` : "—"}
          label="Average rating"
          sub={subs.avgRating ?? undefined}
        />
      </div>

      {/* haat Ads pitch — our team runs campaigns for sellers (lib/ads). */}
      {!awaitingApproval && (
        <Link
          href="/seller/ads"
          className="group border-mist bg-paper hover:border-ink rounded-card mt-8 flex flex-col gap-3 border p-5 transition-colors sm:flex-row sm:items-center sm:justify-between md:p-6"
        >
          <span className="flex items-start gap-4">
            <Megaphone
              size={28}
              weight="light"
              className="text-madder mt-0.5 shrink-0"
              aria-hidden
            />
            <span>
              <span className="font-serif text-h4 text-ink block">{t("ads.homeCardTitle")}</span>
              <span className="text-body-sm text-stone mt-1 block max-w-xl">
                {t("ads.homeCardBody")}
              </span>
            </span>
          </span>
          <span className="text-body-sm text-ink shrink-0 underline-offset-4 group-hover:underline">
            {t("ads.homeCardCta")} →
          </span>
        </Link>
      )}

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
