/**
 * Pure helpers for the listings review queue — Plan P6.C002.
 *
 * The queue page renders an SLA bucket per row (fresh / soon /
 * overdue) + a per-rule histogram at the top. Both are derived
 * from the rows the page already loaded — no DB seam.
 */

export const REVIEW_SLA_FRESH_HOURS = 12;
export const REVIEW_SLA_SOON_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

export type ReviewSlaBucket = "fresh" | "soon" | "overdue";

export function reviewSlaBucket(updatedAt: Date, now: Date = new Date()): ReviewSlaBucket {
  const ageH = (now.getTime() - new Date(updatedAt).getTime()) / HOUR_MS;
  if (ageH < REVIEW_SLA_FRESH_HOURS) return "fresh";
  if (ageH < REVIEW_SLA_SOON_HOURS) return "soon";
  return "overdue";
}

/** "12h ago" / "1d 4h" / "just now" — short relative time for the SLA tag. */
export function reviewSlaLabel(updatedAt: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - new Date(updatedAt).getTime();
  if (diffMs < 5 * 60 * 1000) return "just now";
  const mins = Math.floor(diffMs / (60 * 1000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h ago`;
}

/**
 * Group the reasons across the queue into a (rule, count) histogram.
 * Used by the queue header to surface "we got 5 counterfeit hits +
 * 2 restricted hits today" at a glance.
 */
export function ruleHistogram(
  rows: Array<{ flaggedReasons: string[] | null }>,
): Array<{ rule: string; count: number }> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const reasons = Array.isArray(row.flaggedReasons) ? row.flaggedReasons : [];
    for (const reason of reasons) {
      const rule = classifyRule(reason);
      counts.set(rule, (counts.get(rule) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([rule, count]) => ({ rule, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Map a flagged-reason string into a coarse rule category. The
 * deterministic scanners drop free-form strings; we bucket them so
 * the histogram reads as "restricted_goods" + "counterfeit" instead
 * of 18 separate phrases.
 */
function classifyRule(reason: string): string {
  const r = reason.toLowerCase();
  if (r.includes("counterfeit") || r.includes("brand")) return "counterfeit";
  if (r.includes("restricted") || r.includes("antique") || r.includes("wildlife")) {
    return "restricted_goods";
  }
  if (r.includes("admin rejection:")) return "admin_override";
  return "other";
}
