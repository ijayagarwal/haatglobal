/**
 * Seller analytics window parser — Plan P5.C075.
 *
 * The URL → [start, end] pure helper. Wrong window math means
 * wrong tile numbers + wrong CSV exports; pin every fallback.
 */

import { describe, expect, it } from "vitest";
import {
  ANALYTICS_WINDOW_KEYS,
  formatWindowDate,
  MAX_CUSTOM_DAYS,
  parseAnalyticsWindow,
} from "@/lib/seller/analytics-window";

const NOW = new Date("2026-06-20T12:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

describe("ANALYTICS_WINDOW_KEYS", () => {
  it("exposes 7d, 30d, 90d, custom in canonical order", () => {
    expect(ANALYTICS_WINDOW_KEYS).toEqual(["7d", "30d", "90d", "custom"]);
  });
});

describe("parseAnalyticsWindow — preset keys", () => {
  it("defaults to 30d when no window is provided", () => {
    const w = parseAnalyticsWindow({}, NOW);
    expect(w.key).toBe("30d");
    expect(w.end.getTime() - w.start.getTime()).toBe(30 * DAY_MS);
  });

  it("returns 7d for window=7d", () => {
    const w = parseAnalyticsWindow({ window: "7d" }, NOW);
    expect(w.key).toBe("7d");
    expect(w.end.getTime() - w.start.getTime()).toBe(7 * DAY_MS);
  });

  it("returns 90d for window=90d", () => {
    const w = parseAnalyticsWindow({ window: "90d" }, NOW);
    expect(w.key).toBe("90d");
    expect(w.end.getTime() - w.start.getTime()).toBe(90 * DAY_MS);
  });

  it("falls back to 30d on an unknown window key", () => {
    expect(parseAnalyticsWindow({ window: "ever" }, NOW).key).toBe("30d");
  });
});

describe("parseAnalyticsWindow — custom range", () => {
  it("accepts a valid custom range", () => {
    const w = parseAnalyticsWindow({ window: "custom", from: "2026-06-01", to: "2026-06-15" }, NOW);
    expect(w.key).toBe("custom");
    expect(w.label).toMatch(/14 days/);
  });

  it("falls back to 30d when custom range has no dates", () => {
    expect(parseAnalyticsWindow({ window: "custom" }, NOW).key).toBe("30d");
  });

  it("falls back to 30d when from > to", () => {
    expect(
      parseAnalyticsWindow({ window: "custom", from: "2026-06-15", to: "2026-06-01" }, NOW).key,
    ).toBe("30d");
  });

  it(`falls back to 30d when custom range exceeds ${MAX_CUSTOM_DAYS} days`, () => {
    expect(
      parseAnalyticsWindow({ window: "custom", from: "2020-01-01", to: "2026-01-01" }, NOW).key,
    ).toBe("30d");
  });

  it("falls back to 30d when from / to aren't parseable dates", () => {
    expect(
      parseAnalyticsWindow({ window: "custom", from: "yesterday", to: "today" }, NOW).key,
    ).toBe("30d");
  });
});

describe("formatWindowDate", () => {
  it("renders YYYY-MM-DD in UTC", () => {
    expect(formatWindowDate(new Date("2026-06-01T23:59:00Z"))).toBe("2026-06-01");
    expect(formatWindowDate(new Date("2026-01-09T00:00:00Z"))).toBe("2026-01-09");
  });

  it("zero-pads single-digit month + day", () => {
    expect(formatWindowDate(new Date("2026-03-05T00:00:00Z"))).toBe("2026-03-05");
  });
});
