/**
 * Collection status classifier — Plan P6.C020.
 *
 * Pin the (publishedAt, now) → status mapping so the admin queue
 * pill + homepage time-gate stay correct as the editorial flow
 * evolves.
 */

import { describe, expect, it } from "vitest";
import {
  collectionStatus,
  collectionStatusHistogram,
  collectionStatusLabel,
} from "@/lib/admin/collection-status";

describe("collectionStatus", () => {
  const now = new Date("2026-06-03T12:00:00Z");

  it("returns draft for publishedAt = null", () => {
    expect(collectionStatus(null, now)).toBe("draft");
  });

  it("returns scheduled when publishedAt is in the future", () => {
    expect(collectionStatus(new Date("2026-06-04T00:00:00Z"), now)).toBe("scheduled");
  });

  it("returns published when publishedAt is in the past", () => {
    expect(collectionStatus(new Date("2026-06-01T00:00:00Z"), now)).toBe("published");
  });

  it("returns published when publishedAt equals now (boundary)", () => {
    expect(collectionStatus(now, now)).toBe("published");
  });

  it("returns scheduled one millisecond ahead of now", () => {
    expect(collectionStatus(new Date(now.getTime() + 1), now)).toBe("scheduled");
  });
});

describe("collectionStatusLabel", () => {
  it("maps to human labels", () => {
    expect(collectionStatusLabel("draft")).toBe("Draft");
    expect(collectionStatusLabel("scheduled")).toBe("Scheduled");
    expect(collectionStatusLabel("published")).toBe("Published");
  });
});

describe("collectionStatusHistogram", () => {
  const now = new Date("2026-06-03T12:00:00Z");

  it("returns all three statuses even when some are zero", () => {
    const hist = collectionStatusHistogram([], now);
    expect(hist.map((h) => h.status)).toEqual(["draft", "scheduled", "published"]);
    expect(hist.every((h) => h.count === 0)).toBe(true);
  });

  it("counts each status correctly", () => {
    const rows = [
      { publishedAt: null },
      { publishedAt: null },
      { publishedAt: new Date("2026-06-04T00:00:00Z") }, // scheduled
      { publishedAt: new Date("2026-06-01T00:00:00Z") }, // published
      { publishedAt: new Date("2026-06-02T00:00:00Z") }, // published
    ];
    const hist = collectionStatusHistogram(rows, now);
    expect(hist.find((h) => h.status === "draft")?.count).toBe(2);
    expect(hist.find((h) => h.status === "scheduled")?.count).toBe(1);
    expect(hist.find((h) => h.status === "published")?.count).toBe(2);
  });
});
