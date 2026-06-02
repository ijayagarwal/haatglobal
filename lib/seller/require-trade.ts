import "server-only";

/**
 * Trade-tier seller gate — Plan P5.C031.
 *
 * /seller/rfqs and the quote-submission flow live behind this. New
 * + verified-tier sellers are redirected to the dashboard with the
 * tier-progress banner (which already explains the trade-tier
 * unlock criteria).
 *
 * Returns the seller row so callers don't re-fetch.
 */

import { redirect } from "next/navigation";
import { requireSeller } from "@/lib/auth/session";
import type { Seller, User } from "@/lib/db/schema";
import { getSellerByUserId } from "./onboarding";

export async function requireTradeSeller(
  nextPath = "/seller/rfqs",
): Promise<{ profile: User; seller: Seller }> {
  const profile = await requireSeller(nextPath);
  const seller = await getSellerByUserId(profile.id);
  if (!seller) {
    redirect("/seller/signup");
  }
  if (seller.tier !== "trade") {
    redirect("/seller");
  }
  return { profile, seller };
}
