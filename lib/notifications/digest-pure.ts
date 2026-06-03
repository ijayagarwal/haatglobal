/**
 * Pure helpers for the 24h notification digest — Plan P5.C090.
 *
 * The eligibility rule + the elapsed-time math are testable
 * without a DB seam; the sweep orchestrator (lib/notifications/
 * digest.ts) wraps DB reads around them.
 */

export const DIGEST_AGE_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

/**
 * A notification is digest-eligible when:
 *   • the user hasn't read it yet (readAt is null)
 *   • we haven't already sent a digest including it (emailedAt is null)
 *   • it was created at least DIGEST_AGE_HOURS ago
 */
export function isDigestEligible(
  input: {
    createdAt: Date;
    readAt: Date | null;
    emailedAt: Date | null;
  },
  now: Date = new Date(),
): boolean {
  if (input.readAt) return false;
  if (input.emailedAt) return false;
  const ageMs = now.getTime() - new Date(input.createdAt).getTime();
  return ageMs >= DIGEST_AGE_HOURS * HOUR_MS;
}

/**
 * Compute the cutoff timestamp the sweep query uses as a
 * WHERE clause. Anything older than the cutoff is eligible
 * (subject to readAt/emailedAt checks).
 */
export function digestCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - DIGEST_AGE_HOURS * HOUR_MS);
}
