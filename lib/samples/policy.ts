/**
 * B2B sample-order policy — Plan P5.C047.
 *
 * Pure helpers for the per-buyer cap + the conversion-nudge timing
 * logic. The orchestrator (lib/samples/order.ts) calls these
 * inside the server actions / cron.
 *
 * Hard rules from Build Spec §9.4 + Plan P5.C047 / P5.C049:
 *   • 5 samples per business account per rolling 30-day window
 *   • Sample price: $1 USD (100 cents minor)
 *   • Shipping is platform-paid (DHL Express subsidy)
 *   • Conversion nudges at 7 + 14 days post-delivery, one each
 *
 * Single source of truth for these magic numbers.
 */

export const SAMPLE_PRICE_USD_MINOR = 100;
export const SAMPLE_CAP_PER_30_DAYS = 5;
export const SAMPLE_CAP_WINDOW_DAYS = 30;
export const SAMPLE_NUDGE_MILESTONES = ["7d", "14d"] as const;
export type SampleNudgeMilestone = (typeof SAMPLE_NUDGE_MILESTONES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
const MILESTONE_DAYS: Record<SampleNudgeMilestone, number> = {
  "7d": 7,
  "14d": 14,
};

export type SampleCapCheck =
  | { ok: true; remaining: number }
  | { ok: false; reason: string; remaining: 0 };

/**
 * Decide whether a buyer can request another sample right now.
 * The caller supplies the count of samples this buyer placed in
 * the trailing 30 days; we apply the cap.
 */
export function checkSampleCap(samplesInWindow: number): SampleCapCheck {
  if (samplesInWindow >= SAMPLE_CAP_PER_30_DAYS) {
    return {
      ok: false,
      reason: `You've hit the ${SAMPLE_CAP_PER_30_DAYS}-sample-per-30-day cap. Try again later or place a bulk order.`,
      remaining: 0,
    };
  }
  return {
    ok: true,
    remaining: SAMPLE_CAP_PER_30_DAYS - samplesInWindow,
  };
}

/**
 * Decide which nudge milestone (if any) this sample order is due
 * for. Inputs: when the sample was delivered + which milestones
 * have already been fired.
 *
 * Returns the milestone string ("7d" / "14d") that should fire NOW,
 * or null when nothing is due. Each milestone fires once.
 */
export function dueNudge(
  deliveredAt: Date,
  alreadySent: string[],
  now: Date = new Date(),
): SampleNudgeMilestone | null {
  const elapsedDays = (now.getTime() - deliveredAt.getTime()) / DAY_MS;
  // Check 14d before 7d so we don't fire stale milestones on a
  // backlog (cron skips the 7d if the order is already past 14d
  // without one having been sent — covers retroactive runs).
  for (const milestone of [...SAMPLE_NUDGE_MILESTONES].reverse()) {
    if (alreadySent.includes(milestone)) continue;
    if (elapsedDays >= MILESTONE_DAYS[milestone]) {
      return milestone;
    }
  }
  return null;
}
