/**
 * Seller contest-window helpers — Plan P4.C065.
 *
 * The contest SLA (48h from request filing) gates the seller's
 * pushback UI. Tests pin both the status guard + the time math
 * deterministically (clock injected) so a future Build Spec §8.3
 * update can't silently shift the window.
 */

import { describe, expect, it } from "vitest";
import {
  isContestableStatus,
  isWithinContestWindow,
  REFUND_CONTEST_WINDOW_HOURS,
} from "@/lib/refunds/contest-window";

describe("isContestableStatus", () => {
  it.each(["pending", "approved", "refunded"])("%s is contestable", (status) => {
    expect(isContestableStatus(status)).toBe(true);
  });

  it.each(["contested", "denied", "closed"])("%s is terminal — not contestable", (status) => {
    expect(isContestableStatus(status)).toBe(false);
  });

  it("unknown statuses default to not contestable (closed-set)", () => {
    expect(isContestableStatus("wat")).toBe(false);
  });
});

describe("isWithinContestWindow", () => {
  const filedAt = new Date("2026-06-01T10:00:00Z");

  it("zero elapsed → within", () => {
    expect(isWithinContestWindow(filedAt, filedAt)).toBe(true);
  });

  it("1 hour after → within", () => {
    const now = new Date(filedAt.getTime() + 60 * 60 * 1000);
    expect(isWithinContestWindow(filedAt, now)).toBe(true);
  });

  it("exactly 48h after → still within (inclusive boundary)", () => {
    const now = new Date(filedAt.getTime() + REFUND_CONTEST_WINDOW_HOURS * 60 * 60 * 1000);
    expect(isWithinContestWindow(filedAt, now)).toBe(true);
  });

  it("48h + 1 ms after → outside", () => {
    const now = new Date(filedAt.getTime() + REFUND_CONTEST_WINDOW_HOURS * 60 * 60 * 1000 + 1);
    expect(isWithinContestWindow(filedAt, now)).toBe(false);
  });

  it("a week later → way outside", () => {
    const now = new Date(filedAt.getTime() + 7 * 24 * 60 * 60 * 1000);
    expect(isWithinContestWindow(filedAt, now)).toBe(false);
  });
});

describe("REFUND_CONTEST_WINDOW_HOURS", () => {
  it("is 48 — the Build Spec §8.3 contract", () => {
    expect(REFUND_CONTEST_WINDOW_HOURS).toBe(48);
  });
});
