/**
 * Shared queue-SLA helpers — Plan P6.C009.
 *
 * Centralises the fresh / soon / overdue age-bucket math the admin
 * queues share (refunds, support, listings review). The refunds
 * queue keeps its own tighter thresholds because the contested-
 * refund SLA in Build Spec §8.3 is 48h; everything else uses the
 * 12 / 24 / 36 spread that worked well for the listings review
 * queue in P6.C002.
 */

export type SlaBucket = "fresh" | "soon" | "overdue";

const HOUR_MS = 60 * 60 * 1000;

export type SlaThresholds = {
  freshHours: number;
  soonHours: number;
};

/**
 * Generic bucket: fresh < freshHours, soon < soonHours, overdue
 * otherwise. The two helpers below partial-apply the support and
 * refund thresholds so callers don't have to remember the numbers.
 */
export function slaBucket(
  slaStart: Date,
  thresholds: SlaThresholds,
  now: Date = new Date(),
): SlaBucket {
  const ageH = (now.getTime() - new Date(slaStart).getTime()) / HOUR_MS;
  if (ageH < thresholds.freshHours) return "fresh";
  if (ageH < thresholds.soonHours) return "soon";
  return "overdue";
}

/** "12h ago" / "1d 4h" / "just now" — short relative label. */
export function slaLabel(slaStart: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - new Date(slaStart).getTime();
  if (diffMs < 5 * 60 * 1000) return "just now";
  const mins = Math.floor(diffMs / (60 * 1000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h ago`;
}

// Support tickets: response within a business day, so 12h fresh /
// 24h soon / overdue past a day.
export const SUPPORT_SLA: SlaThresholds = { freshHours: 12, soonHours: 24 };

export function supportSlaBucket(slaStart: Date, now: Date = new Date()): SlaBucket {
  return slaBucket(slaStart, SUPPORT_SLA, now);
}
