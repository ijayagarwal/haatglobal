/**
 * Story-freshness helper — Plan P5.C095.
 *
 * Pins the 90-day window the sage dot reads against. Misfires
 * either over-trust (stale stories get a dot) or under-trust
 * (active sellers look dormant) — both eat into the signal.
 */

import { describe, expect, it } from "vitest";
import { isStoryFresh, STORY_FRESHNESS_DAYS } from "@/lib/seller/story-freshness";

const NOW = new Date("2026-06-20T12:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

describe("STORY_FRESHNESS_DAYS", () => {
  it("is 90 days per spec §13.5", () => {
    expect(STORY_FRESHNESS_DAYS).toBe(90);
  });
});

describe("isStoryFresh", () => {
  it("returns false when storyUpdatedAt is null", () => {
    expect(isStoryFresh(null, NOW)).toBe(false);
  });

  it("returns true for a story updated today", () => {
    expect(isStoryFresh(NOW, NOW)).toBe(true);
  });

  it("returns true at exactly 90 days (boundary)", () => {
    expect(isStoryFresh(new Date(NOW.getTime() - 90 * DAY_MS), NOW)).toBe(true);
  });

  it("returns false at 91 days", () => {
    expect(isStoryFresh(new Date(NOW.getTime() - 91 * DAY_MS), NOW)).toBe(false);
  });

  it("returns true within the window", () => {
    expect(isStoryFresh(new Date(NOW.getTime() - 30 * DAY_MS), NOW)).toBe(true);
  });

  it("returns false for a future-dated story (data corruption defence)", () => {
    expect(isStoryFresh(new Date(NOW.getTime() + 1 * DAY_MS), NOW)).toBe(false);
  });

  it("defaults to the current time when no `now` arg passed", () => {
    expect(isStoryFresh(new Date(Date.now() - 5 * DAY_MS))).toBe(true);
    expect(isStoryFresh(new Date(Date.now() - 200 * DAY_MS))).toBe(false);
  });
});
