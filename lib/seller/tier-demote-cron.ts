import "server-only";

/**
 * Tier demotion cron — Plan P5.C013.
 *
 * Runs every hour. For each seller with `tierDemotionWarnedAt`
 * set + the 7-day window elapsed:
 *
 *   • Re-run evaluateTier on the current row. If the answer is
 *     still demote → flip the tier, fire the `demoted` email,
 *     audit-log the change, clear the warning columns.
 *   • If the answer is no longer demote (seller recovered just in
 *     time) → just clear the warning columns + audit-log the clear.
 *
 * Returns the number of sellers actually demoted, the number whose
 * warning was cleared, and the number examined.
 */

import { and, eq, isNotNull, lte } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";
import { sendSellerTierEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { recordSellerEvent } from "./audit";
import { evaluateTier } from "./tier";

const WINDOW_DAYS = 7;
const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000";

export type TierDemoteResult = {
  examined: number;
  demoted: number;
  cleared: number;
};

export async function runTierDemoteSweep(now: Date = new Date()): Promise<TierDemoteResult> {
  const cutoff = new Date(now.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const due = await db
    .select()
    .from(sellers)
    .where(and(isNotNull(sellers.tierDemotionWarnedAt), lte(sellers.tierDemotionWarnedAt, cutoff)));

  if (due.length === 0) return { examined: 0, demoted: 0, cleared: 0 };

  let demoted = 0;
  let cleared = 0;
  for (const seller of due) {
    const evalResult = evaluateTier(seller);

    if (evalResult.demoted) {
      // Apply the demotion. We use the seller's persisted current
      // tier as `previous` (could differ if a promotion landed
      // during the 7d window; in that case `evalResult.demoted` is
      // false and we go to the clear path below).
      try {
        await db
          .update(sellers)
          .set({
            tier: evalResult.next,
            tierDemotionWarnedAt: null,
            tierDemotionWarnedTo: null,
          })
          .where(eq(sellers.id, seller.id));

        await recordSellerEvent({
          actorId: SYSTEM_ACTOR_ID,
          sellerId: seller.id,
          action: "seller.tier_changed",
          payload: {
            from: evalResult.previous,
            to: evalResult.next,
            kind: "demotion",
            windowDays: WINDOW_DAYS,
          },
        }).catch((e) => console.error("audit log failed for seller.tier_changed", e));

        const [u] = await db
          .select({ email: users.email, name: users.name })
          .from(users)
          .where(eq(users.id, seller.userId))
          .limit(1);
        if (u?.email) {
          await sendSellerTierEmail({
            to: u.email,
            sellerFirstName: u.name?.split(" ")[0] ?? null,
            kind: "demoted",
            targetTier: evalResult.next,
          });
        }

        demoted += 1;
        log.info(
          { sellerId: seller.id, from: evalResult.previous, to: evalResult.next },
          "tier demotion applied after 7d window",
        );
      } catch (err) {
        captureException(err, {
          tags: { area: "tier", action: "demote-cron" },
          extra: { sellerId: seller.id },
        });
      }
    } else {
      // Seller recovered during the window. Clear the warning.
      try {
        await db
          .update(sellers)
          .set({ tierDemotionWarnedAt: null, tierDemotionWarnedTo: null })
          .where(eq(sellers.id, seller.id));

        await recordSellerEvent({
          actorId: SYSTEM_ACTOR_ID,
          sellerId: seller.id,
          action: "seller.tier_demotion_cleared",
          payload: { tier: evalResult.next, source: "cron" },
        }).catch((e) => console.error("audit log failed for seller.tier_demotion_cleared", e));

        cleared += 1;
        log.info(
          { sellerId: seller.id, tier: evalResult.next },
          "tier demotion warning cleared by cron",
        );
      } catch (err) {
        captureException(err, {
          tags: { area: "tier", action: "demote-cron-clear" },
          extra: { sellerId: seller.id },
        });
      }
    }
  }

  return { examined: due.length, demoted, cleared };
}

export const TIER_DEMOTE_WINDOW_DAYS = WINDOW_DAYS;
