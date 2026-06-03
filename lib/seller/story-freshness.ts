/**
 * Story-freshness helper — Plan P5.C092.
 *
 * A "fresh" story is one the seller has updated in the last 90
 * days. The sage dot signals to buyers that the artisan is
 * actively present on haat (not a stale page from a year ago).
 *
 * Pure; same input → same output. Caller pages do the seller-row
 * load + pass storyUpdatedAt in.
 */

export const STORY_FRESHNESS_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isStoryFresh(storyUpdatedAt: Date | null, now: Date = new Date()): boolean {
  if (!storyUpdatedAt) return false;
  const ageMs = now.getTime() - new Date(storyUpdatedAt).getTime();
  return ageMs >= 0 && ageMs <= STORY_FRESHNESS_DAYS * DAY_MS;
}
