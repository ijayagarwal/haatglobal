/**
 * Admin review-queue helpers — Plan P6.C005.
 *
 * Pins the SLA bucket math + the rule histogram the queue header
 * renders against. SLA threshold misses change the visual
 * weighting of "needs action now" — keep them honest.
 */

import { describe, expect, it } from "vitest";
import {
  REVIEW_SLA_FRESH_HOURS,
  REVIEW_SLA_SOON_HOURS,
  reviewSlaBucket,
  reviewSlaLabel,
  ruleHistogram,
} from "@/lib/admin/review-queue-stats";

const NOW = new Date("2026-06-20T12:00:00Z");
const HOUR_MS = 60 * 60 * 1000;

describe("constants", () => {
  it("fresh at 12h, soon at 24h", () => {
    expect(REVIEW_SLA_FRESH_HOURS).toBe(12);
    expect(REVIEW_SLA_SOON_HOURS).toBe(24);
  });
});

describe("reviewSlaBucket", () => {
  it("returns fresh for a 5-hour-old row", () => {
    expect(reviewSlaBucket(new Date(NOW.getTime() - 5 * HOUR_MS), NOW)).toBe("fresh");
  });

  it("returns soon at the 12-hour boundary", () => {
    expect(reviewSlaBucket(new Date(NOW.getTime() - 12 * HOUR_MS), NOW)).toBe("soon");
  });

  it("returns soon at 23 hours", () => {
    expect(reviewSlaBucket(new Date(NOW.getTime() - 23 * HOUR_MS), NOW)).toBe("soon");
  });

  it("returns overdue at exactly 24 hours", () => {
    expect(reviewSlaBucket(new Date(NOW.getTime() - 24 * HOUR_MS), NOW)).toBe("overdue");
  });

  it("returns overdue at 2 days", () => {
    expect(reviewSlaBucket(new Date(NOW.getTime() - 48 * HOUR_MS), NOW)).toBe("overdue");
  });
});

describe("reviewSlaLabel", () => {
  it("renders 'just now' for a fresh row", () => {
    expect(reviewSlaLabel(new Date(NOW.getTime() - 2 * 60 * 1000), NOW)).toBe("just now");
  });

  it("renders minutes when under an hour", () => {
    expect(reviewSlaLabel(new Date(NOW.getTime() - 12 * 60 * 1000), NOW)).toBe("12m ago");
  });

  it("renders hours under a day", () => {
    expect(reviewSlaLabel(new Date(NOW.getTime() - 5 * HOUR_MS), NOW)).toBe("5h ago");
  });

  it("renders Xd Yh past a day", () => {
    expect(reviewSlaLabel(new Date(NOW.getTime() - 26 * HOUR_MS), NOW)).toBe("1d 2h ago");
  });
});

describe("ruleHistogram", () => {
  it("returns empty for an empty queue", () => {
    expect(ruleHistogram([])).toEqual([]);
  });

  it("bins counterfeit hits by keyword", () => {
    const out = ruleHistogram([
      { flaggedReasons: ["counterfeit brand match: Gucci"] },
      { flaggedReasons: ["brand keyword Louis Vuitton"] },
    ]);
    expect(out).toEqual([{ rule: "counterfeit", count: 2 }]);
  });

  it("bins restricted-goods hits", () => {
    const out = ruleHistogram([
      { flaggedReasons: ["restricted: antique ivory"] },
      { flaggedReasons: ["wildlife flag"] },
    ]);
    expect(out.find((r) => r.rule === "restricted_goods")?.count).toBe(2);
  });

  it("collapses admin rejections into their own bucket", () => {
    const out = ruleHistogram([
      { flaggedReasons: ["Admin rejection: thin description"] },
      { flaggedReasons: ["Admin rejection: copyright"] },
    ]);
    expect(out).toEqual([{ rule: "admin_override", count: 2 }]);
  });

  it("buckets unknown reasons into 'other'", () => {
    const out = ruleHistogram([{ flaggedReasons: ["mystery"] }, { flaggedReasons: ["weird"] }]);
    expect(out).toEqual([{ rule: "other", count: 2 }]);
  });

  it("sorts buckets by count descending", () => {
    const out = ruleHistogram([
      { flaggedReasons: ["counterfeit"] },
      { flaggedReasons: ["counterfeit"] },
      { flaggedReasons: ["restricted: antique"] },
    ]);
    expect(out[0]?.rule).toBe("counterfeit");
    expect(out[0]?.count).toBe(2);
    expect(out[1]?.rule).toBe("restricted_goods");
  });

  it("ignores rows with null flaggedReasons", () => {
    expect(ruleHistogram([{ flaggedReasons: null }])).toEqual([]);
  });
});
