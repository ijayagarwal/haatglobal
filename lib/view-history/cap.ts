/**
 * Pure view-history helpers — Plan P5.C065.
 *
 * Caps + window math the buyer home / category page / privacy
 * settings rely on. Keeping the bounds + the 90-day retention
 * window centralized means changing the rule is a single edit.
 */

export const VIEW_HISTORY_HOME_LIMIT = 20;
export const VIEW_HISTORY_CATEGORY_STRIP_LIMIT = 6;
export const VIEW_HISTORY_RETENTION_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Compute the lower-bound timestamp for the retention window.
 * Anything older is purgeable by the cron.
 */
export function viewHistoryRetentionStart(now: Date = new Date()): Date {
  return new Date(now.getTime() - VIEW_HISTORY_RETENTION_DAYS * DAY_MS);
}

/**
 * Take the freshest N rows from an already-sorted view-history
 * list. Pure, so the caller's DB query stays a plain ORDER BY +
 * LIMIT — this helper is for tests + the in-memory fallback paths.
 */
export function capLatest<T>(rows: T[], limit: number): T[] {
  return rows.slice(0, limit);
}

/**
 * Filter rows to those still inside the retention window. Pure —
 * the cron uses this for the purge candidate set; the UI relies
 * on the DB-side WHERE clause.
 */
export function withinRetention<T extends { lastViewedAt: Date }>(
  rows: T[],
  now: Date = new Date(),
): T[] {
  const cutoff = viewHistoryRetentionStart(now).getTime();
  return rows.filter((r) => new Date(r.lastViewedAt).getTime() >= cutoff);
}
