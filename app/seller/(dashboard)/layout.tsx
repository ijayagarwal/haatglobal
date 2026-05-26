import { SellerNav } from "@/components/shared/SellerNav";
import { requireRole } from "@/lib/auth/session";
import { getSellerByUserId } from "@/lib/seller/onboarding";

/**
 * Seller dashboard surface. The (dashboard) route group keeps this layout off
 * the /seller/signup flow (which has its own full-screen shell). Gates to
 * type=seller and derives RFQ visibility from the trade tier.
 *
 * Bottom padding leaves room for the mobile tab bar (SellerNav).
 */
export default async function SellerDashboardLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireRole("seller", "/seller");
  const seller = await getSellerByUserId(profile.id);
  const showRfqs = seller?.tier === "trade";

  return (
    <div className="bg-bone min-h-screen">
      <SellerNav showRfqs={showRfqs} />
      <main className="mx-auto max-w-[1280px] px-6 pb-24 pt-8 md:px-8 md:pb-12">{children}</main>
    </div>
  );
}
