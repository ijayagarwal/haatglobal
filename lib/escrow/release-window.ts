/**
 * Pure date-math for the escrow release window. Lives in its own file
 * so tests can pull `escrowReleaseAt` without dragging Drizzle + env
 * into jsdom (CLAUDE.md HARD RULE).
 */

/** Buyer cooling-off window before escrow funds are formally owed to the seller. */
export const ESCROW_RELEASE_WINDOW_DAYS = 7;

/**
 * Returns the release timestamp given a delivery time. Adds exactly N
 * days; no business-day calendars — the spec's window is about buyer
 * comfort, not bank settlement times.
 */
export function escrowReleaseAt(deliveredAt: Date, windowDays = ESCROW_RELEASE_WINDOW_DAYS): Date {
  const next = new Date(deliveredAt.getTime());
  next.setUTCDate(next.getUTCDate() + windowDays);
  return next;
}
