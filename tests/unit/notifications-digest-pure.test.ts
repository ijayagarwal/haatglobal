/**
 * Notification digest eligibility — Plan P5.C090.
 *
 * The cron uses isDigestEligible + digestCutoff to decide which
 * rows land in this run's batch. Wrong threshold here either
 * spams users (early fires) or buries them in silence (late
 * fires), so pin the 24h boundary tight.
 */

import { describe, expect, it } from "vitest";
import { DIGEST_AGE_HOURS, digestCutoff, isDigestEligible } from "@/lib/notifications/digest-pure";

const NOW = new Date("2026-06-20T12:00:00Z");
const HOUR_MS = 60 * 60 * 1000;

describe("DIGEST_AGE_HOURS", () => {
  it("is 24 hours per Build Spec §13.4", () => {
    expect(DIGEST_AGE_HOURS).toBe(24);
  });
});

describe("digestCutoff", () => {
  it("returns now minus 24 hours", () => {
    const cutoff = digestCutoff(NOW);
    expect(NOW.getTime() - cutoff.getTime()).toBe(24 * HOUR_MS);
  });

  it("defaults to the current time when no arg passed", () => {
    const before = Date.now();
    const cutoff = digestCutoff();
    const after = Date.now();
    expect(cutoff.getTime()).toBeGreaterThanOrEqual(before - 24 * HOUR_MS);
    expect(cutoff.getTime()).toBeLessThanOrEqual(after - 24 * HOUR_MS);
  });
});

describe("isDigestEligible", () => {
  const base = {
    createdAt: new Date(NOW.getTime() - 25 * HOUR_MS),
    readAt: null,
    emailedAt: null,
  } as const;

  it("approves a 25-hour-old unread + un-emailed notification", () => {
    expect(isDigestEligible(base, NOW)).toBe(true);
  });

  it("rejects when readAt is set (user already saw it)", () => {
    expect(isDigestEligible({ ...base, readAt: new Date(NOW.getTime() - 1 * HOUR_MS) }, NOW)).toBe(
      false,
    );
  });

  it("rejects when emailedAt is set (we already digested it)", () => {
    expect(
      isDigestEligible({ ...base, emailedAt: new Date(NOW.getTime() - 1 * HOUR_MS) }, NOW),
    ).toBe(false);
  });

  it("rejects when the notification is fresh (< 24h)", () => {
    expect(
      isDigestEligible({ ...base, createdAt: new Date(NOW.getTime() - 12 * HOUR_MS) }, NOW),
    ).toBe(false);
  });

  it("accepts at exactly the 24-hour boundary", () => {
    expect(
      isDigestEligible({ ...base, createdAt: new Date(NOW.getTime() - 24 * HOUR_MS) }, NOW),
    ).toBe(true);
  });

  it("rejects when read AND emailed (defensive: both set)", () => {
    expect(
      isDigestEligible(
        {
          ...base,
          readAt: new Date(NOW.getTime() - 1 * HOUR_MS),
          emailedAt: new Date(NOW.getTime() - 12 * HOUR_MS),
        },
        NOW,
      ),
    ).toBe(false);
  });

  it("treats string-shaped createdAt as a Date (transit shape)", () => {
    expect(
      isDigestEligible(
        {
          // @ts-expect-error simulating wire shape
          createdAt: new Date(NOW.getTime() - 25 * HOUR_MS).toISOString(),
          readAt: null,
          emailedAt: null,
        },
        NOW,
      ),
    ).toBe(true);
  });
});
