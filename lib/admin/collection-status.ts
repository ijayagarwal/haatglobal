/**
 * Pure collection-status helpers — Plan P6.C016-018.
 *
 * Maps the (publishedAt, isFeatured) pair to a status label the
 * admin list pages render as a pill. Time-aware: a publishedAt
 * in the future is "Scheduled", not "Published". The renderer
 * passes `now` so tests can pin behaviour without time mocking.
 */

export type CollectionStatus = "draft" | "scheduled" | "published";

export function collectionStatus(
  publishedAt: Date | null,
  now: Date = new Date(),
): CollectionStatus {
  if (publishedAt === null) return "draft";
  return new Date(publishedAt).getTime() <= now.getTime() ? "published" : "scheduled";
}

export function collectionStatusLabel(status: CollectionStatus): string {
  if (status === "draft") return "Draft";
  if (status === "scheduled") return "Scheduled";
  return "Published";
}

/**
 * Histogram across the three statuses for the admin list header.
 * Includes zero-count statuses so the chip layout doesn't shift.
 */
export function collectionStatusHistogram(
  rows: Array<{ publishedAt: Date | null }>,
  now: Date = new Date(),
): Array<{ status: CollectionStatus; count: number }> {
  const counts: Record<CollectionStatus, number> = { draft: 0, scheduled: 0, published: 0 };
  for (const r of rows) counts[collectionStatus(r.publishedAt, now)]++;
  return (["draft", "scheduled", "published"] as const).map((s) => ({
    status: s,
    count: counts[s],
  }));
}
