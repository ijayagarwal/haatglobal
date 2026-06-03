/**
 * Refund-queue stats helpers — Plan P6.C010.
 *
 * Pin the SLA bucket boundaries (8h, 24h) and the histogram sort
 * so the queue header copy stays correct as we add tiers.
 */

import { describe, expect, it } from "vitest";
import {
  refundSlaBucket,
  refundSlaLabel,
  refundTierHistogram,
  refundTierLabel,
} from "@/lib/admin/refund-queue-stats";

describe("refundSlaBucket", () => {
  const start = new Date("2026-06-03T10:00:00Z");

  it("returns fresh when the clock just started", () => {
    expect(refundSlaBucket(start, new Date("2026-06-03T10:05:00Z"))).toBe("fresh");
  });

  it("returns fresh just before the 8h boundary", () => {
    const justBefore = new Date(start.getTime() + 8 * 60 * 60 * 1000 - 1);
    expect(refundSlaBucket(start, justBefore)).toBe("fresh");
  });

  it("flips to soon exactly at the 8h boundary", () => {
    const exactly = new Date(start.getTime() + 8 * 60 * 60 * 1000);
    expect(refundSlaBucket(start, exactly)).toBe("soon");
  });

  it("stays soon just before the 24h boundary", () => {
    const justBefore = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
    expect(refundSlaBucket(start, justBefore)).toBe("soon");
  });

  it("flips to overdue exactly at the 24h boundary", () => {
    const exactly = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    expect(refundSlaBucket(start, exactly)).toBe("overdue");
  });

  it("stays overdue well past the boundary", () => {
    const days = new Date(start.getTime() + 5 * 24 * 60 * 60 * 1000);
    expect(refundSlaBucket(start, days)).toBe("overdue");
  });
});

describe("refundSlaLabel", () => {
  const start = new Date("2026-06-03T10:00:00Z");

  it("returns 'just now' for very recent timestamps", () => {
    expect(refundSlaLabel(start, new Date("2026-06-03T10:02:00Z"))).toBe("just now");
  });

  it("returns minutes for sub-hour gaps", () => {
    expect(refundSlaLabel(start, new Date("2026-06-03T10:32:00Z"))).toBe("32m ago");
  });

  it("returns hours for sub-day gaps", () => {
    expect(refundSlaLabel(start, new Date("2026-06-03T16:00:00Z"))).toBe("6h ago");
  });

  it("returns d + h for multi-day gaps", () => {
    expect(refundSlaLabel(start, new Date("2026-06-05T14:00:00Z"))).toBe("2d 4h ago");
  });
});

describe("refundTierHistogram", () => {
  it("returns an empty array when no rows", () => {
    expect(refundTierHistogram([])).toEqual([]);
  });

  it("counts rows per tier", () => {
    const rows = [
      { tier: "keep_it" },
      { tier: "keep_it" },
      { tier: "partial_or_return" },
      { tier: "full_return" },
    ];
    const hist = refundTierHistogram(rows);
    expect(hist).toEqual([
      { tier: "keep_it", count: 2 },
      { tier: "partial_or_return", count: 1 },
      { tier: "full_return", count: 1 },
    ]);
  });

  it("sorts descending by count so the queue surfaces the busiest tier first", () => {
    const rows = [
      { tier: "full_return" },
      { tier: "keep_it" },
      { tier: "keep_it" },
      { tier: "keep_it" },
      { tier: "partial_or_return" },
      { tier: "partial_or_return" },
    ];
    const hist = refundTierHistogram(rows);
    expect(hist.map((h) => h.tier)).toEqual(["keep_it", "partial_or_return", "full_return"]);
  });
});

describe("refundTierLabel", () => {
  it("maps keep_it to the seller-facing label", () => {
    expect(refundTierLabel("keep_it")).toBe("Keep-it");
  });

  it("maps partial_or_return", () => {
    expect(refundTierLabel("partial_or_return")).toBe("Partial or return");
  });

  it("maps full_return", () => {
    expect(refundTierLabel("full_return")).toBe("Full return");
  });

  it("passes unknown tiers through verbatim (defensive)", () => {
    expect(refundTierLabel("future_tier_xyz")).toBe("future_tier_xyz");
  });
});
