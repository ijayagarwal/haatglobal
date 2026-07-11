import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { SellerAccountForm } from "@/components/seller/SellerAccountForm";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { isSellerOnboarded } from "@/lib/seller/onboarding";

export const metadata = {
  title: "Become a seller",
};

export default async function SellerAccountPage() {
  // Already a seller? Where they go depends on whether they finished setup:
  //   • onboarded (completed OR admin-approved) → their dashboard (don't
  //     drop a live seller back into the signup funnel when they tap
  //     "Start your shop").
  //   • mid-onboarding → resume at business basics.
  // Already a buyer? They continue here to upgrade to a seller account.
  const profile = await getProfile();
  if (profile?.type === "seller") {
    const [seller] = await db
      .select({
        onboardingCompletedAt: sellers.onboardingCompletedAt,
        adminApprovedAt: sellers.adminApprovedAt,
      })
      .from(sellers)
      .where(eq(sellers.userId, profile.id))
      .limit(1);
    redirect(seller && isSellerOnboarded(seller) ? "/seller" : "/seller/signup/business");
  }
  return <SellerAccountForm />;
}
