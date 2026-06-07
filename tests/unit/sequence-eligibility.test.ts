/**
 * Sequence eligibility — Plan P6.C080.
 *
 * The cron's daily window is +1d wide; pin the lower + upper
 * boundary for both stages.
 */

import { describe, expect, it } from "vitest";
import { daysForStage, isInSequenceWindow, type SequenceStage } from "@/lib/sequences/eligibility";

const DAY = 24 * 60 * 60 * 1000;
const SIGNUP = new Date("2026-06-01T00:00:00Z");

describe("isInSequenceWindow — day3", () => {
  const stage: SequenceStage = "day3";

  it("rejects same-day signup", () => {
    expect(isInSequenceWindow(SIGNUP, stage, SIGNUP)).toBe(false);
  });

  it("rejects day 2", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 2 * DAY))).toBe(false);
  });

  it("accepts exactly at day 3 (lower boundary)", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 3 * DAY))).toBe(true);
  });

  it("accepts mid-window (day 3 + 12h)", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 3.5 * DAY))).toBe(true);
  });

  it("rejects at day 4 (upper boundary — exclusive)", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 4 * DAY))).toBe(false);
  });

  it("rejects late catch-up at day 14", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 14 * DAY))).toBe(false);
  });
});

describe("isInSequenceWindow — day7", () => {
  const stage: SequenceStage = "day7";

  it("rejects day 6", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 6 * DAY))).toBe(false);
  });

  it("accepts exactly at day 7", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 7 * DAY))).toBe(true);
  });

  it("rejects at day 8", () => {
    expect(isInSequenceWindow(SIGNUP, stage, new Date(SIGNUP.getTime() + 8 * DAY))).toBe(false);
  });
});

describe("daysForStage", () => {
  it("maps stages to day counts", () => {
    expect(daysForStage("day3")).toBe(3);
    expect(daysForStage("day7")).toBe(7);
  });
});
