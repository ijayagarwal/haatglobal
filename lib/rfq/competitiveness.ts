/**
 * Quote-competitiveness percentile — Plan P5.C034.
 *
 * Pure ranking helper. Given a seller's quote + the cohort of peer
 * quotes on the same RFQ, returns "top X% in this cohort".
 *
 * Sellers see this as immediate feedback after submitting a quote
 * — "Your quote is in the top 30%" — so they know whether to
 * tighten before the 48h window closes.
 *
 * Three signals are weighted (Build Spec §9.2 priorities):
 *   • unit price (40%)        — biggest contractual lever
 *   • lead time days (30%)    — delivery readiness
 *   • MOQ (30%)               — flexibility on volume
 *
 * In each dimension, "more competitive" means smaller. The peer's
 * mid-rank vs the seller's value gives a 0-1 percentile per metric;
 * the weighted average is the composite competitiveness score.
 *
 * Buyers do not see this number — it's seller-side only.
 */

export type PeerQuoteSnapshot = {
  unitPriceUsdMinor: number | null;
  leadTimeDays: number | null;
  moq: number | null;
};

export type Competitiveness = {
  /** Composite competitiveness score, 0-1. 1.0 = best in cohort. */
  score: number;
  /** Top X% bucket — integer 1-100, smaller = better. */
  topPct: number;
  /** Human-readable label rendered on the seller dashboard. */
  label: string;
};

const WEIGHTS: Record<keyof PeerQuoteSnapshot, number> = {
  unitPriceUsdMinor: 0.4,
  leadTimeDays: 0.3,
  moq: 0.3,
};

/**
 * Compute competitiveness of `self` against `peers`. Returns null
 * when comparison is impossible — no peers yet, or the seller's
 * quote is missing every numeric metric.
 */
export function competitivenessOf(
  self: PeerQuoteSnapshot,
  peers: PeerQuoteSnapshot[],
): Competitiveness | null {
  if (peers.length === 0) return null;
  if (self.unitPriceUsdMinor == null && self.leadTimeDays == null && self.moq == null) {
    return null;
  }

  const metrics = ["unitPriceUsdMinor", "leadTimeDays", "moq"] as const;

  let weightedSum = 0;
  let usedWeight = 0;
  for (const metric of metrics) {
    const selfVal = self[metric];
    if (selfVal == null) continue;
    const peerVals = peers.map((p) => p[metric]).filter((v): v is number => v != null);
    if (peerVals.length === 0) continue;

    // Mid-rank percentile: (# peers strictly worse + ties/2) / N.
    // "Worse" means larger, since smaller is better in every metric.
    const strictlyWorse = peerVals.filter((v) => v > selfVal).length;
    const ties = peerVals.filter((v) => v === selfVal).length;
    const percentile = (strictlyWorse + ties / 2) / peerVals.length;

    weightedSum += percentile * WEIGHTS[metric];
    usedWeight += WEIGHTS[metric];
  }

  if (usedWeight === 0) return null;

  const score = weightedSum / usedWeight;
  // Convert to top X% — score 1.0 ⇒ top 1%; score 0.0 ⇒ bottom (100%).
  const topPct = Math.max(1, Math.min(100, Math.round((1 - score) * 100)));

  return {
    score,
    topPct,
    label: labelFor(topPct),
  };
}

function labelFor(topPct: number): string {
  if (topPct <= 10) return "Top 10% — strong contender";
  if (topPct <= 30) return "Top 30% — competitive";
  if (topPct <= 50) return "Around the median";
  if (topPct <= 75) return "Below median — consider tightening";
  return "Bottom quartile — likely to be passed over";
}
