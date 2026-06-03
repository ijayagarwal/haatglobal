/**
 * Pure refund-queue helpers — Plan P6.C006.
 *
 * Builds the SLA pill + the tier-histogram the admin queue header
 * shows. Contested-refund SLA is 48h per Build Spec §8.3; we
 * surface 8h (fresh), 24h (soon), >=24h (overdue) buckets so the
 * admin can spot creeping-late items before they cross the line.
 */

export const REFUND_SLA_FRESH_HOURS = 8;
export const REFUND_SLA_SOON_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

export type RefundSlaBucket = "fresh" | "soon" | "overdue";

/**
 * Age bucket relative to the moment that started the SLA clock.
 * Contested refunds: clock starts at contestedAt.
 * Pending refunds:   clock starts at createdAt.
 */
export function refundSlaBucket(slaStart: Date, now: Date = new Date()): RefundSlaBucket {
  const ageH = (now.getTime() - new Date(slaStart).getTime()) / HOUR_MS;
  if (ageH < REFUND_SLA_FRESH_HOURS) return "fresh";
  if (ageH < REFUND_SLA_SOON_HOURS) return "soon";
  return "overdue";
}

/** "12h ago" / "1d 4h" / "just now" — short relative label. */
export function refundSlaLabel(slaStart: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - new Date(slaStart).getTime();
  if (diffMs < 5 * 60 * 1000) return "just now";
  const mins = Math.floor(diffMs / (60 * 1000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h ago`;
}

/**
 * Group rows by refund tier so the queue header can render
 * "Keep-it 3 · Partial 2 · Full return 1".
 */
export function refundTierHistogram(
  rows: Array<{ tier: string }>,
): Array<{ tier: string; count: number }> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.tier, (counts.get(row.tier) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([tier, count]) => ({ tier, count }))
    .sort((a, b) => b.count - a.count);
}

/** Human label for a refund tier code, matching the seller / buyer copy. */
export function refundTierLabel(tier: string): string {
  if (tier === "keep_it") return "Keep-it";
  if (tier === "partial_or_return") return "Partial or return";
  if (tier === "full_return") return "Full return";
  return tier;
}
