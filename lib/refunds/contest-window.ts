/**
 * Pure helpers for the seller contest window — Plan P4.C061.
 *
 * Extracted from contest.ts so unit tests can pin the SLA math
 * without dragging in @/lib/auth / @/lib/db. The window is a
 * compile-time constant; changing it is a deliberate Build Spec
 * §8.3 decision, not a knob to flip.
 */

export const REFUND_CONTEST_WINDOW_HOURS = 48;

const CONTESTABLE_STATUSES = new Set<string>(["pending", "approved", "refunded"]);

/**
 * Whether a request in this status is eligible for the seller's
 * contest UI. `contested`/`denied`/`closed` are terminal; the rest
 * (pending / approved / refunded) is contestable.
 */
export function isContestableStatus(status: string): boolean {
  return CONTESTABLE_STATUSES.has(status);
}

/**
 * Whether the request is still within the 48h SLA window.
 * `now` is injectable so tests can pin the clock.
 */
export function isWithinContestWindow(filedAt: Date, now: Date = new Date()): boolean {
  const ageMs = now.getTime() - filedAt.getTime();
  return ageMs <= REFUND_CONTEST_WINDOW_HOURS * 60 * 60 * 1000;
}
