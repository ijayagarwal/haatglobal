/**
 * GDPR / DPDP hard-purge window — Plan P6.C064.
 *
 * Pure helper that decides whether a soft-deleted user row is
 * due for hard purge. Lives outside the cron so the boundary
 * tests can exhaustively cover edge cases (deletedAt = now,
 * deletedAt + 89 days, deletedAt + 90 days, deletedAt missing)
 * without needing to mock the system clock inside the cron.
 *
 * The 90-day window mirrors the legal-hold horizon documented in
 * docs/compliance-posture.md — contested refunds + tax records
 * close within that window, so the user's row remains intact
 * for any open dispute.
 */

export const PURGE_AFTER_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SoftDeletedRecord = {
  /** Stamp of the soft-delete. Null = not deleted at all. */
  deletedAt: Date | null;
};

/**
 * True iff the row is soft-deleted and the 90-day legal-hold
 * window has elapsed. False on:
 *
 *   • not soft-deleted (deletedAt === null)
 *   • inside the window
 *   • exactly at the window boundary (we hold one more day to
 *     avoid races with same-day disputes opened just before
 *     deletion)
 */
export function isPurgeDue(record: SoftDeletedRecord, now: Date = new Date()): boolean {
  if (record.deletedAt === null) return false;
  const elapsed = now.getTime() - new Date(record.deletedAt).getTime();
  return elapsed > PURGE_AFTER_DAYS * DAY_MS;
}

/** Computes the exact moment a record becomes purge-due. */
export function purgeDueAt(deletedAt: Date): Date {
  return new Date(new Date(deletedAt).getTime() + PURGE_AFTER_DAYS * DAY_MS);
}
