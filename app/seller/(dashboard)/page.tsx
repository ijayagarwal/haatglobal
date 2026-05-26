import Link from "next/link";
import { MetricTile } from "@/components/seller/MetricTile";
import { TierProgressBanner } from "@/components/seller/TierProgressBanner";
import { Card, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { formatCurrency } from "@/lib/i18n/format";
import { getSellerByUserId } from "@/lib/seller/onboarding";

export const metadata = { title: "Seller dashboard" };

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * Seller dashboard home — Design System v2 §10 S-02. Greeting strip, 4 metric
 * tiles, "needs your attention", recent orders, tier progress.
 *
 * Metrics read from the sellers rollup row (all-time totals). Windowed metrics
 * (this-week / this-month) + real attention cards + recent orders wire up in
 * P2.C041-C045 once the orders table exists. New sellers see honest zeros.
 */
export default async function SellerDashboardPage() {
  const profile = await requireSeller("/seller");
  const seller = await getSellerByUserId(profile.id);
  const firstName = profile.name?.split(" ")[0];

  const totalOrders = seller?.totalOrders ?? 0;
  const gmvInr = seller?.totalGmvInr ?? 0;
  const avgRating = seller?.avgRating ?? null;

  return (
    <div>
      {/* Greeting strip */}
      <div className="mb-8">
        <h1 className="font-serif text-[28px] tracking-[-0.5px]">
          {greeting()}
          {firstName ? `, ${firstName}.` : "."}
        </h1>
        <p className="text-body-sm text-stone mt-1">
          {totalOrders === 0
            ? "Your shop is live. Add your first product to start receiving orders."
            : `${totalOrders} ${totalOrders === 1 ? "order" : "orders"} all time · keep it going.`}
        </p>
      </div>

      {/* Metric tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricTile
          value={0}
          label="Orders this week"
          sub={totalOrders === 0 ? "No orders yet" : undefined}
        />
        <MetricTile
          value={formatCurrency(gmvInr, "INR", { hideDecimals: true })}
          label="GMV this month"
        />
        <MetricTile
          value={formatCurrency(0, "INR", { hideDecimals: true })}
          label="Pending payout"
          sub="Nothing in escrow yet"
        />
        <MetricTile
          value={avgRating ? `${avgRating.toFixed(1)} ★` : "—"}
          label="Average rating"
          sub={avgRating ? undefined : "No reviews yet"}
        />
      </div>

      {/* Needs your attention */}
      <section className="mt-12">
        <h2 className="font-serif text-h3 mb-4">Needs your attention</h2>
        <Card>
          <EmptyState
            title="All caught up. Time for chai."
            description="When an order needs packing or a review needs a reply, it'll show up here."
            action={
              <Link href="/seller/listings/new" className="text-ink underline underline-offset-4">
                Add a product →
              </Link>
            }
          />
        </Card>
      </section>

      {/* Recent orders */}
      <section className="mt-12">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-serif text-h3">Recent orders</h2>
          <Link href="/seller/orders" className="text-body-sm text-stone hover:text-ink">
            View all →
          </Link>
        </div>
        <Card>
          <CardTitle className="sr-only">Recent orders</CardTitle>
          <EmptyState
            title="Your first order will arrive soon."
            description="In the meantime, make sure your listings are complete and your story is told."
          />
        </Card>
      </section>

      {/* Tier progress */}
      <TierProgressBanner tier={seller?.tier ?? "new"} totalOrders={totalOrders} />
    </div>
  );
}
