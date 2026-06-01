import "server-only";

/**
 * One-call convenience: recompute the seller's rollups, then run
 * the tier evaluator + persist + email. Used by every event hook
 * (order delivered / review submitted / refund resolved) so the
 * call sites stay one line each.
 *
 * Returns the post-evaluation result for callers that want to
 * surface promotion / warning state in the response (mostly the
 * admin debug surface; cron paths don't care).
 */

import { recomputeSellerRollups } from "./rollups";
import { type ApplyTierResult, applyTierEvaluation } from "./tier-evaluate";

const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000";

export async function recomputeAndApplyTier(
  sellerId: string,
  actorId: string = SYSTEM_ACTOR_ID,
): Promise<ApplyTierResult | null> {
  const seller = await recomputeSellerRollups(sellerId);
  if (!seller) return null;
  return applyTierEvaluation(actorId, seller);
}
