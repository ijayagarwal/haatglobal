import "server-only";

/**
 * Seller onboarding helpers (server-only).
 *
 * ensureSellerSetup is the idempotent bridge that turns an authenticated user
 * into a seller: it upgrades type buyer→seller (never downgrades admin/support)
 * and creates the empty sellers row. Called from the email registration action
 * AND from the business step (so Google-OAuth sellers, who land as 'buyer' from
 * the callback, get upgraded when they continue the seller flow).
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type Seller, sellers, users } from "@/lib/db/schema";

export async function ensureSellerSetup(userId: string): Promise<Seller> {
  // Upgrade buyer → seller only. Never downgrade admin/support/field_rep.
  await db
    .update(users)
    .set({ type: "seller" })
    .where(and(eq(users.id, userId), eq(users.type, "buyer")));

  await db
    .insert(sellers)
    .values({ userId, tier: "new", onboardingMethod: "web_self" })
    .onConflictDoNothing({ target: sellers.userId });

  const rows = await db.select().from(sellers).where(eq(sellers.userId, userId)).limit(1);
  return rows[0];
}

export async function getSellerByUserId(userId: string): Promise<Seller | null> {
  const rows = await db.select().from(sellers).where(eq(sellers.userId, userId)).limit(1);
  return rows[0] ?? null;
}

/**
 * Is this seller past onboarding and belongs on the dashboard, not in the
 * signup funnel? True once they finished onboarding OR an admin has
 * approved them. The admin-approval clause is the fix for a real bug: an
 * approved seller whose `onboarding_completed_at` was never stamped (they
 * closed the tab before the celebration page ran finalisation) was being
 * bounced back into the funnel every time they tapped "Start your shop".
 */
export function isSellerOnboarded(
  seller: Pick<Seller, "onboardingCompletedAt" | "adminApprovedAt">,
): boolean {
  return Boolean(seller.onboardingCompletedAt || seller.adminApprovedAt);
}
