/**
 * Pure email-sequence eligibility — Plan P6.C079.
 *
 * The lifecycle-email cron polls every (user, signupAt) and
 * asks "is this user past the day-N window for stage X?". This
 * pure helper centralises the rule so the cron stays a thin
 * loop and the boundary tests pin every day-zero-vs-day-N edge.
 *
 * Idempotency at the send layer (keyed on `{template}:{userId}`)
 * makes the cron safe to over-fire — the email helpers won't
 * double-send. The eligibility function is the read-side gate
 * that keeps the load tiny.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export type SequenceStage = "day3" | "day7";

/**
 * True iff `signupAt` is within the (stage, +1d) inclusive
 * window — i.e. the cron picks up users whose stage day has
 * elapsed but who haven't already been emailed.
 *
 * For day-3: signupAt + 3d <= now < signupAt + 4d.
 * For day-7: signupAt + 7d <= now < signupAt + 8d.
 *
 * The +1d window keeps the cron's daily cadence tolerant of
 * weekend skip / brief outages; once a user falls past the
 * window the email never sends (no point landing the day-3
 * touch on day 14).
 */
export function isInSequenceWindow(
  signupAt: Date,
  stage: SequenceStage,
  now: Date = new Date(),
): boolean {
  const days = stage === "day3" ? 3 : 7;
  const lower = signupAt.getTime() + days * DAY_MS;
  const upper = lower + DAY_MS;
  const t = now.getTime();
  return t >= lower && t < upper;
}

/** Day-count target for a stage — handy in copy + cron logs. */
export function daysForStage(stage: SequenceStage): number {
  return stage === "day3" ? 3 : 7;
}
