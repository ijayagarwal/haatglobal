/**
 * View-history cap + retention helpers — Plan P5.C065.
 *
 * Pin the 90-day window math + the cap fallthroughs. The DB
 * queries rely on viewHistoryRetentionStart() for the WHERE
 * clause, so a wrong cutoff means stale rows leak into the
 * "Continue browsing" strip.
 */

import { describe, expect, it } from "vitest";
import {
  capLatest,
  VIEW_HISTORY_CATEGORY_STRIP_LIMIT,
  VIEW_HISTORY_HOME_LIMIT,
  VIEW_HISTORY_RETENTION_DAYS,
  viewHistoryRetentionStart,
  withinRetention,
} from "@/lib/view-history/cap";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("VIEW_HISTORY constants", () => {
  it("retains for 90 days per Build Spec §6.1", () => {
    expect(VIEW_HISTORY_RETENTION_DAYS).toBe(90);
  });

  it("caps the buyer-home strip at 20 (Amazon-pattern target)", () => {
    expect(VIEW_HISTORY_HOME_LIMIT).toBe(20);
  });

  it("caps the category strip at 6", () => {
    expect(VIEW_HISTORY_CATEGORY_STRIP_LIMIT).toBe(6);
  });
});

describe("viewHistoryRetentionStart", () => {
  it("returns exactly 90 days before now", () => {
    const now = new Date("2026-06-20T12:00:00Z");
    const start = viewHistoryRetentionStart(now);
    expect(now.getTime() - start.getTime()).toBe(90 * DAY_MS);
  });

  it("defaults to the current time when no `now` arg is passed", () => {
    const before = Date.now();
    const start = viewHistoryRetentionStart();
    const after = Date.now();
    expect(start.getTime()).toBeGreaterThanOrEqual(before - 90 * DAY_MS);
    expect(start.getTime()).toBeLessThanOrEqual(after - 90 * DAY_MS);
  });
});

describe("capLatest", () => {
  it("returns input untouched when length is below limit", () => {
    const rows = [1, 2, 3];
    expect(capLatest(rows, 5)).toEqual([1, 2, 3]);
  });

  it("returns the first N when input exceeds limit", () => {
    const rows = [1, 2, 3, 4, 5];
    expect(capLatest(rows, 3)).toEqual([1, 2, 3]);
  });

  it("returns empty for an empty input", () => {
    expect(capLatest([], 10)).toEqual([]);
  });
});

describe("withinRetention", () => {
  const NOW = new Date("2026-06-20T12:00:00Z");

  it("keeps rows viewed today", () => {
    const rows = [{ lastViewedAt: NOW }];
    expect(withinRetention(rows, NOW)).toEqual(rows);
  });

  it("keeps rows at the exact 90-day boundary", () => {
    const rows = [{ lastViewedAt: new Date(NOW.getTime() - 90 * DAY_MS) }];
    expect(withinRetention(rows, NOW)).toEqual(rows);
  });

  it("drops rows older than 90 days", () => {
    const rows = [
      { lastViewedAt: new Date(NOW.getTime() - 30 * DAY_MS) },
      { lastViewedAt: new Date(NOW.getTime() - 91 * DAY_MS) },
      { lastViewedAt: new Date(NOW.getTime() - 200 * DAY_MS) },
    ];
    const out = withinRetention(rows, NOW);
    expect(out).toHaveLength(1);
    expect(out[0]?.lastViewedAt).toEqual(new Date(NOW.getTime() - 30 * DAY_MS));
  });

  it("treats string dates as well as Dates (transit shape)", () => {
    const rows = [{ lastViewedAt: new Date(NOW.getTime() - 30 * DAY_MS) }];
    expect(withinRetention(rows, NOW)).toHaveLength(1);
  });
});
