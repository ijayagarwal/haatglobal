import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Seller dashboard" };

/**
 * Seller dashboard home — minimal stub. The full greeting strip + metric tiles
 * + "needs your attention" + recent orders land in P1.C076 / P2.C041.
 */
export default async function SellerDashboardPage() {
  const profile = await requireRole("seller", "/seller");
  const firstName = profile.name?.split(" ")[0];

  return (
    <div>
      <h1 className="font-serif text-h1">
        {firstName ? `Good day, ${firstName}.` : "Welcome to your shop."}
      </h1>
      <p className="text-body text-stone mt-2">
        Your dashboard — orders, listings, payouts, analytics — takes shape in the next sprints.
      </p>
    </div>
  );
}
