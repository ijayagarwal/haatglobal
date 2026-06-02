/**
 * Pure matcher types + ranking helpers — Plan P5.C027.
 *
 * The orchestrator (lib/rfq/match.ts, server-only) loads candidates
 * from the DB + calls Claude for the AI re-rank. The scoring math
 * lives here so unit tests can pin it without a DB seam.
 */

import { z } from "zod";

/** Pre-filter snapshot of a seller candidate for the matcher. */
export type SellerCandidate = {
  sellerId: string;
  /** Total of this seller's published products in the RFQ's
   *  category. Higher = more depth in the lane. */
  matchingProductCount: number;
  /** Whether the seller has at least one product that ships to
   *  the RFQ's destination country. Required (true) to pass the
   *  hard filter. */
  shipsToDestination: boolean;
  /** Trade tier? Hard filter — only trade-tier sellers see RFQs
   *  per Build Spec §10. */
  isTradeTier: boolean;
  /** Lifetime delivered orders rollup — sellers with track records
   *  rank higher on equal AI relevance. */
  totalOrders: number;
  /** Avg rating from published reviews. NULL = no reviews yet. */
  avgRating: number | null;
  /** Days since the most recent listing was published — fresher
   *  catalogue = more responsive seller. NULL = never. */
  daysSinceLastListing: number | null;
};

export const SHORTLIST_SIZE = 50;
export const INVITE_COUNT = 10;

/**
 * Rule-based filter. Trade-tier + has at least one matching
 * product + ships to destination. Returns the survivors; the
 * AI re-rank runs over the top SHORTLIST_SIZE by deterministic
 * ranking helpers below.
 */
export function filterRuleBased(candidates: SellerCandidate[]): SellerCandidate[] {
  return candidates.filter(
    (c) => c.isTradeTier && c.shipsToDestination && c.matchingProductCount > 0,
  );
}

/**
 * Deterministic pre-AI ranker. Combines (a) matching product depth,
 * (b) rating, (c) orders. Used to pick which SHORTLIST_SIZE
 * survivors get the AI re-rank — keeps Claude's context tractable
 * when a category has hundreds of trade-tier sellers.
 */
export function preAiRank(candidates: SellerCandidate[]): SellerCandidate[] {
  return [...candidates].sort((a, b) => {
    const aDepth = Math.min(a.matchingProductCount, 10);
    const bDepth = Math.min(b.matchingProductCount, 10);
    if (bDepth !== aDepth) return bDepth - aDepth;
    const aRating = a.avgRating ?? 0;
    const bRating = b.avgRating ?? 0;
    if (bRating !== aRating) return bRating - aRating;
    return b.totalOrders - a.totalOrders;
  });
}

/**
 * Take the top SHORTLIST_SIZE for the AI re-rank.
 */
export function shortlistForAi(candidates: SellerCandidate[]): SellerCandidate[] {
  return preAiRank(candidates).slice(0, SHORTLIST_SIZE);
}

// ---------------------------------------------------------------------------
// AI rank — Zod schema for Claude's structured output
// ---------------------------------------------------------------------------

/**
 * Claude returns one entry per shortlisted seller with:
 *   • score 0-1 (1 = perfect fit)
 *   • brief reasoning (PII-safe, surfaces on the buyer's "Best
 *     match" tooltip)
 */
export const aiRankResultSchema = z.object({
  rankings: z.array(
    z.object({
      sellerId: z.string(),
      score: z.number().min(0).max(1),
      reasoning: z.string().max(200).optional(),
    }),
  ),
});

export type AiRankResult = z.infer<typeof aiRankResultSchema>;

/**
 * Apply the AI rankings to the shortlist + pick the top INVITE_COUNT
 * for actual invitation. Sellers Claude didn't rate get a 0-score
 * (treated as "no signal" — we drop them from the cohort).
 *
 * Pure for testability.
 */
export function pickInvitees(
  shortlist: SellerCandidate[],
  ai: AiRankResult,
): Array<{ seller: SellerCandidate; score: number; reasoning?: string }> {
  const scoreById = new Map(
    ai.rankings.map((r) => [r.sellerId, { score: r.score, reasoning: r.reasoning }]),
  );
  return shortlist
    .map((s) => {
      const ai = scoreById.get(s.sellerId);
      return {
        seller: s,
        score: ai?.score ?? 0,
        reasoning: ai?.reasoning,
      };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, INVITE_COUNT);
}
