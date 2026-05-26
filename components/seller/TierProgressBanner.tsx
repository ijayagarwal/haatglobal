import Link from "next/link";
import type { SellerTier } from "@/components/brand/TierBadge";

/**
 * <TierProgressBanner /> — Design System v2 §10 S-02 bottom banner.
 *
 * Shows what the seller needs to reach the next tier. Hidden at trade (top
 * tier). Copy + progress reflect the requirements in Build Spec §10.
 *
 * Order counts are placeholders until the orders table exists (Phase 3); the
 * messaging is correct and the bar fills from sellers.totalOrders.
 */

const NEXT: Record<
  Exclude<SellerTier, "trade">,
  { label: string; need: string; target: number }
> = {
  new: {
    label: "haat verified",
    need: "Add GST + complete 5 successful orders (4.0★+)",
    target: 5,
  },
  verified: {
    label: "haat trade",
    need: "Add IEC + reach 50 orders (4.5★+) + factory verification — unlocks B2B RFQs",
    target: 50,
  },
};

export function TierProgressBanner({
  tier,
  totalOrders,
}: {
  tier: SellerTier;
  totalOrders: number;
}) {
  if (tier === "trade") return null;
  const next = NEXT[tier];
  const pct = Math.min(100, Math.round((totalOrders / next.target) * 100));
  const remaining = Math.max(0, next.target - totalOrders);

  return (
    <section className="bg-bone-d border-indigo/40 rounded-card mt-12 border-s-2 p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <p className="text-body font-medium">
            {remaining > 0
              ? `You're ${remaining} ${remaining === 1 ? "order" : "orders"} from ${next.label}.`
              : `You've met the order count for ${next.label}.`}
          </p>
          <p className="text-body-sm text-stone mt-1">{next.need}</p>
          <div className="bg-mist mt-3 h-1.5 w-full max-w-xs overflow-hidden rounded-pill">
            <div className="bg-indigo h-full rounded-pill" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <Link
          href="/seller/settings"
          className="text-body-sm text-indigo shrink-0 underline-offset-4 hover:underline"
        >
          See requirements →
        </Link>
      </div>
    </section>
  );
}
