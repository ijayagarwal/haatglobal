import "server-only";

/**
 * Server-side wrapper that runs evaluateTier and persists the outcome.
 *
 * Called from order-completion / review-submitted / refund-resolved
 * flows once those exist (Phase 3-5). Until then it's safe to call ad-hoc
 * from any code path that mutates fields computeTier reads (orders rollup,
 * KYC verifications, GST/IEC adds).
 *
 * Promotion → write the new tier + a sellers.tier_changed event in audit
 *             logs + (later) send the promotion email.
 * Demotion  → DO NOT write here. Per spec §10.1 demotions get a 7-day
 *             warning window before they take effect. The warning flow
 *             lands at P5.C013; this function returns the demoted=true
 *             signal but defers the write.
 * No change → no-op.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type Seller, sellers } from "@/lib/db/schema";
import { recordSellerEvent } from "./audit";
import { evaluateTier, type TierEvaluation } from "./tier";

export type ApplyTierResult = TierEvaluation & {
  persisted: boolean;
  reason?: string;
};

export async function applyTierEvaluation(
  actorId: string,
  seller: Seller,
): Promise<ApplyTierResult> {
  const evalResult = evaluateTier(seller);

  if (!evalResult.changed) {
    return { ...evalResult, persisted: false, reason: "no change" };
  }

  if (evalResult.demoted) {
    // Spec §10.1: demotions get a 7-day warning before applying. The warning
    // flow lands at P5.C013; until then we surface the signal but DO NOT
    // demote silently — that would erase a seller's badge without notice.
    return {
      ...evalResult,
      persisted: false,
      reason: "demotion deferred to P5.C013 warning flow",
    };
  }

  await db.update(sellers).set({ tier: evalResult.next }).where(eq(sellers.id, seller.id));

  await recordSellerEvent({
    actorId,
    sellerId: seller.id,
    action: "seller.tier_changed",
    payload: { from: evalResult.previous, to: evalResult.next },
  }).catch((e) => console.error("audit log failed for seller.tier_changed", e));

  return { ...evalResult, persisted: true };
}
