import "server-only";

/**
 * Server-side tier-evaluation wrapper — Plan P5.C011-014.
 *
 * Called from order-delivered / review-submitted / refund-resolved
 * flows. Re-reads the seller, runs `evaluateTier`, and:
 *
 *   • Promotion → persists the new tier, audit-logs the change,
 *                 fires the promotion email, clears any in-flight
 *                 demotion warning (a comeback win cancels the
 *                 cooling-off clock).
 *   • Demotion  → does NOT persist immediately. Per spec §10.1 the
 *                 seller gets a 7-day warning window. We stamp
 *                 `tierDemotionWarnedAt` + the target tier, fire
 *                 the warning email, audit-log the warn event,
 *                 and let the demote cron (P5.C013) flip the tier
 *                 after the window if the seller hasn't recovered.
 *                 Re-warns are no-ops while the clock is ticking.
 *   • No change → if a previously-warned seller has now recovered
 *                 (computeTier says current tier is fine), clear
 *                 the warning + audit-log the clear event.
 *   • No change, no prior warning → silent no-op.
 *
 * Returns a TierEvaluation + a few flags so the caller can branch
 * UI without reading the row back.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type Seller, sellers, users } from "@/lib/db/schema";
import { sendSellerTierEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { recordSellerEvent } from "./audit";
import { evaluateTier, type TierEvaluation } from "./tier";

export type ApplyTierResult = TierEvaluation & {
  persisted: boolean;
  warned: boolean;
  warningCleared: boolean;
  reason?: string;
};

export async function applyTierEvaluation(
  actorId: string,
  seller: Seller,
): Promise<ApplyTierResult> {
  // Admin tier override (P6.C003): when a human admin has pinned
  // the tier, the automatic evaluator never touches it. Returns
  // a no-change result so callers don't act on a stale eval.
  if (seller.tierOverrideAt !== null) {
    return {
      previous: seller.tier,
      next: seller.tier,
      changed: false,
      promoted: false,
      demoted: false,
      persisted: false,
      warned: false,
      warningCleared: false,
    };
  }

  const evalResult = evaluateTier(seller);

  // ---------------------------------------------------------------------
  // Promotion path — persist + clear any old warning + email
  // ---------------------------------------------------------------------
  if (evalResult.promoted) {
    const wasWarned = seller.tierDemotionWarnedAt !== null;
    await db
      .update(sellers)
      .set({
        tier: evalResult.next,
        tierDemotionWarnedAt: null,
        tierDemotionWarnedTo: null,
      })
      .where(eq(sellers.id, seller.id));

    await recordSellerEvent({
      actorId,
      sellerId: seller.id,
      action: "seller.tier_changed",
      payload: { from: evalResult.previous, to: evalResult.next, kind: "promotion" },
    }).catch((e) => console.error("audit log failed for seller.tier_changed", e));

    fireTierEmail(seller.id, "promoted", evalResult.next).catch((err) => {
      captureException(err, { tags: { area: "tier", action: "promotion_email" } });
    });

    log.info(
      { sellerId: seller.id, from: evalResult.previous, to: evalResult.next },
      "seller tier promoted",
    );
    return { ...evalResult, persisted: true, warned: false, warningCleared: wasWarned };
  }

  // ---------------------------------------------------------------------
  // Demotion path — warn (only on first detection) + audit + email
  // ---------------------------------------------------------------------
  if (evalResult.demoted) {
    // Already warned for the same target? No-op. The demote cron
    // (P5.C013) handles the actual flip once the 7d window elapses.
    if (seller.tierDemotionWarnedAt !== null && seller.tierDemotionWarnedTo === evalResult.next) {
      return {
        ...evalResult,
        persisted: false,
        warned: false,
        warningCleared: false,
        reason: "already warned",
      };
    }
    await db
      .update(sellers)
      .set({
        tierDemotionWarnedAt: new Date(),
        tierDemotionWarnedTo: evalResult.next,
      })
      .where(eq(sellers.id, seller.id));

    await recordSellerEvent({
      actorId,
      sellerId: seller.id,
      action: "seller.tier_demotion_warned",
      payload: { current: evalResult.previous, target: evalResult.next },
    }).catch((e) => console.error("audit log failed for seller.tier_demotion_warned", e));

    fireTierEmail(seller.id, "warned", evalResult.next).catch((err) => {
      captureException(err, { tags: { area: "tier", action: "warning_email" } });
    });

    log.info(
      { sellerId: seller.id, current: evalResult.previous, target: evalResult.next },
      "seller tier demotion warning issued",
    );
    return {
      ...evalResult,
      persisted: false,
      warned: true,
      warningCleared: false,
      reason: "demotion warning issued; 7-day window starts now",
    };
  }

  // ---------------------------------------------------------------------
  // No-change path — clear stale warning if the seller recovered
  // ---------------------------------------------------------------------
  if (seller.tierDemotionWarnedAt !== null) {
    await db
      .update(sellers)
      .set({ tierDemotionWarnedAt: null, tierDemotionWarnedTo: null })
      .where(eq(sellers.id, seller.id));

    await recordSellerEvent({
      actorId,
      sellerId: seller.id,
      action: "seller.tier_demotion_cleared",
      payload: { tier: evalResult.next },
    }).catch((e) => console.error("audit log failed for seller.tier_demotion_cleared", e));

    log.info(
      { sellerId: seller.id, tier: evalResult.next },
      "seller tier demotion warning cleared",
    );
    return {
      ...evalResult,
      persisted: false,
      warned: false,
      warningCleared: true,
      reason: "warning cleared on recovery",
    };
  }

  return { ...evalResult, persisted: false, warned: false, warningCleared: false };
}

/**
 * Lookup the seller's email + name + fire the appropriate tier
 * notification. Wrapped in its own function so the main flow stays
 * readable + the failure mode is isolated to the email path.
 */
async function fireTierEmail(
  sellerId: string,
  kind: "promoted" | "warned" | "demoted",
  targetTier: "new" | "verified" | "trade",
): Promise<void> {
  const [row] = await db
    .select({
      email: users.email,
      name: users.name,
    })
    .from(sellers)
    .innerJoin(users, eq(users.id, sellers.userId))
    .where(eq(sellers.id, sellerId))
    .limit(1);
  if (!row?.email) return;
  await sendSellerTierEmail({
    to: row.email,
    sellerFirstName: row.name?.split(" ")[0] ?? null,
    kind,
    targetTier,
  });
}
