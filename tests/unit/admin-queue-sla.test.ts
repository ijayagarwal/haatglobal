/**
 * Shared queue-SLA helper — Plan P6.C010.
 *
 * Pins the support thresholds (12h / 24h) so the queue's "Take it"
 * urgency pill doesn't go red at the wrong moment.
 */

import { describe, expect, it } from "vitest";
import { SUPPORT_SLA, slaBucket, slaLabel, supportSlaBucket } from "@/lib/admin/queue-sla";

describe("slaBucket", () => {
  const start = new Date("2026-06-03T10:00:00Z");
  const thr = { freshHours: 6, soonHours: 12 };

  it("fresh below the fresh boundary", () => {
    expect(slaBucket(start, thr, new Date("2026-06-03T15:59:00Z"))).toBe("fresh");
  });

  it("soon at the fresh boundary", () => {
    expect(slaBucket(start, thr, new Date("2026-06-03T16:00:00Z"))).toBe("soon");
  });

  it("overdue at the soon boundary", () => {
    expect(slaBucket(start, thr, new Date("2026-06-03T22:00:00Z"))).toBe("overdue");
  });
});

describe("supportSlaBucket", () => {
  const start = new Date("2026-06-03T10:00:00Z");

  it("uses 12h as the fresh boundary", () => {
    expect(supportSlaBucket(start, new Date("2026-06-03T21:59:00Z"))).toBe("fresh");
    expect(supportSlaBucket(start, new Date("2026-06-03T22:00:00Z"))).toBe("soon");
  });

  it("uses 24h as the soon boundary", () => {
    expect(supportSlaBucket(start, new Date("2026-06-04T09:59:00Z"))).toBe("soon");
    expect(supportSlaBucket(start, new Date("2026-06-04T10:00:00Z"))).toBe("overdue");
  });

  it("exposes the threshold constants for callers that need them", () => {
    expect(SUPPORT_SLA).toEqual({ freshHours: 12, soonHours: 24 });
  });
});

describe("slaLabel", () => {
  const start = new Date("2026-06-03T10:00:00Z");

  it("just now for sub-5-minute gaps", () => {
    expect(slaLabel(start, new Date("2026-06-03T10:04:00Z"))).toBe("just now");
  });

  it("minutes for sub-hour gaps", () => {
    expect(slaLabel(start, new Date("2026-06-03T10:45:00Z"))).toBe("45m ago");
  });

  it("hours for sub-day gaps", () => {
    expect(slaLabel(start, new Date("2026-06-03T14:00:00Z"))).toBe("4h ago");
  });

  it("d + h for multi-day gaps", () => {
    expect(slaLabel(start, new Date("2026-06-06T13:00:00Z"))).toBe("3d 3h ago");
  });
});
