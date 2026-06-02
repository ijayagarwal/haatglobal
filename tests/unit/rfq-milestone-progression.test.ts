/**
 * Production-milestone progression — Plan P5.C055.
 *
 * Pins the canonical ordering + duplicate-prevention rules. Mistakes
 * here surface to the buyer as wrong progress bars or stuck
 * "already posted" errors — both bad UX, both blocked by these tests.
 */

import { describe, expect, it } from "vitest";
import {
  canPostMilestone,
  MILESTONES,
  type Milestone,
  nextMilestone,
  progressFraction,
} from "@/lib/rfq/milestone-progression";

describe("MILESTONES", () => {
  it("declares the canonical Build Spec §9.1 ordering", () => {
    expect(MILESTONES).toEqual([
      "raw_materials",
      "in_production",
      "qc",
      "shipped",
      "customs",
      "delivered",
    ]);
  });
});

describe("canPostMilestone", () => {
  it("approves a fresh first milestone", () => {
    expect(canPostMilestone({ milestone: "raw_materials", alreadyReached: [] })).toEqual({
      ok: true,
    });
  });

  it("approves skipping ahead (small runs may skip in_production)", () => {
    expect(canPostMilestone({ milestone: "qc", alreadyReached: ["raw_materials"] })).toEqual({
      ok: true,
    });
  });

  it("rejects re-posting a milestone already reached", () => {
    const out = canPostMilestone({
      milestone: "qc",
      alreadyReached: ["raw_materials", "qc"],
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/already posted/);
  });

  it("rejects ANY post once delivered is in the set", () => {
    // in_production isn't yet reached in this set but the delivered
    // state freezes further posts.
    const out = canPostMilestone({
      milestone: "in_production" as Milestone,
      alreadyReached: ["raw_materials", "qc", "shipped", "customs", "delivered"],
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/delivered/);
  });
});

describe("nextMilestone", () => {
  it("returns raw_materials for a fresh contract", () => {
    expect(nextMilestone([])).toBe("raw_materials");
  });

  it("returns the next canonical step after raw_materials", () => {
    expect(nextMilestone(["raw_materials"])).toBe("in_production");
  });

  it("skips past already-reached milestones", () => {
    expect(nextMilestone(["raw_materials", "in_production", "qc"])).toBe("shipped");
  });

  it("returns the next missing step even if an earlier one was skipped", () => {
    expect(nextMilestone(["raw_materials", "qc"])).toBe("in_production");
  });

  it("returns null once everything is reached", () => {
    expect(nextMilestone([...MILESTONES])).toBeNull();
  });
});

describe("progressFraction", () => {
  it("returns 0 for an empty list", () => {
    expect(progressFraction([])).toBe(0);
  });

  it("returns 1.0 when delivered is in the set", () => {
    expect(progressFraction(["raw_materials", "delivered"])).toBe(1);
  });

  it("reflects the canonical index of the highest milestone reached", () => {
    // raw_materials = idx 0 → 1/6 ≈ 0.167
    expect(progressFraction(["raw_materials"])).toBeCloseTo(1 / 6, 5);
    // qc = idx 2 → 3/6 = 0.5
    expect(progressFraction(["raw_materials", "in_production", "qc"])).toBeCloseTo(3 / 6, 5);
    // shipped (idx 3) reached even with skips → 4/6
    expect(progressFraction(["raw_materials", "shipped"])).toBeCloseTo(4 / 6, 5);
  });
});
