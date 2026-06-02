/**
 * Production-milestone progression — Plan P5.C053-054.
 *
 * Pure helpers that map "milestones already reached" → "next
 * recommended milestone" + validation that a posting is allowed
 * (no duplicates; valid enum).
 *
 * Build Spec §9.1 milestone order:
 *   raw_materials → in_production → qc → shipped → customs → delivered
 *
 * We do NOT hard-enforce order — small runs sometimes skip
 * `in_production` (single-stage production), and some sellers
 * batch raw_materials + QC photos into one update. So:
 *   • Duplicates are blocked (one row per (contract, milestone))
 *   • Skipping ahead is allowed
 *   • The "suggested next" is the canonical Spec §9.1 order minus
 *     anything already reached
 */

export const MILESTONES = [
  "raw_materials",
  "in_production",
  "qc",
  "shipped",
  "customs",
  "delivered",
] as const;

export type Milestone = (typeof MILESTONES)[number];

export const MILESTONE_LABEL: Record<Milestone, string> = {
  raw_materials: "Raw materials",
  in_production: "In production",
  qc: "QC pass",
  shipped: "Shipped",
  customs: "Customs",
  delivered: "Delivered",
};

export type ProgressionCheck = { ok: true } | { ok: false; reason: string };

/**
 * Validate that the seller can post this milestone now. Pure —
 * the action wraps in a DB tx.
 */
export function canPostMilestone(input: {
  milestone: Milestone;
  alreadyReached: Milestone[];
}): ProgressionCheck {
  if (input.alreadyReached.includes(input.milestone)) {
    return {
      ok: false,
      reason: `${MILESTONE_LABEL[input.milestone]} is already posted.`,
    };
  }
  if (input.alreadyReached.includes("delivered")) {
    return {
      ok: false,
      reason: "This order is delivered — no more milestone updates.",
    };
  }
  return { ok: true };
}

/**
 * Pick the next milestone the seller should report. Returns null
 * once `delivered` is in the set.
 */
export function nextMilestone(alreadyReached: Milestone[]): Milestone | null {
  for (const m of MILESTONES) {
    if (!alreadyReached.includes(m)) return m;
  }
  return null;
}

/**
 * Compute fractional progress 0–1 for a progress-bar render.
 * delivered = 1.0; nothing reached = 0.0.
 */
export function progressFraction(alreadyReached: Milestone[]): number {
  if (alreadyReached.length === 0) return 0;
  if (alreadyReached.includes("delivered")) return 1;
  // Use the index of the latest-in-canonical-order reached
  // milestone so skips don't bump the bar past where it should be.
  let highestIdx = -1;
  for (let i = 0; i < MILESTONES.length; i++) {
    if (alreadyReached.includes(MILESTONES[i] as Milestone)) {
      highestIdx = i;
    }
  }
  if (highestIdx < 0) return 0;
  return (highestIdx + 1) / MILESTONES.length;
}
