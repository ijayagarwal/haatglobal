/**
 * B2B sample policy — Plan P5.C050.
 *
 * Pins the cap-checking + nudge-timing logic. Both run hot on the
 * critical paths: cap-check guards every sample-request submission;
 * dueNudge runs once per delivered sample per hourly cron iteration.
 */

import { describe, expect, it } from "vitest";
import {
  checkSampleCap,
  dueNudge,
  SAMPLE_CAP_PER_30_DAYS,
  SAMPLE_NUDGE_MILESTONES,
} from "@/lib/samples/policy";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("checkSampleCap", () => {
  it("approves an empty window", () => {
    expect(checkSampleCap(0)).toEqual({ ok: true, remaining: SAMPLE_CAP_PER_30_DAYS });
  });

  it("reports remaining for partial use", () => {
    expect(checkSampleCap(2)).toEqual({ ok: true, remaining: SAMPLE_CAP_PER_30_DAYS - 2 });
  });

  it("approves the boundary one-below-cap value", () => {
    const out = checkSampleCap(SAMPLE_CAP_PER_30_DAYS - 1);
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.remaining).toBe(1);
  });

  it("rejects when the cap is hit exactly", () => {
    const out = checkSampleCap(SAMPLE_CAP_PER_30_DAYS);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.remaining).toBe(0);
  });

  it("rejects an over-cap state (shouldn't happen in practice, but defensive)", () => {
    const out = checkSampleCap(SAMPLE_CAP_PER_30_DAYS + 5);
    expect(out.ok).toBe(false);
  });

  it("communicates the cap number in the rejection message", () => {
    const out = checkSampleCap(SAMPLE_CAP_PER_30_DAYS);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.reason).toContain(String(SAMPLE_CAP_PER_30_DAYS));
    }
  });
});

describe("dueNudge", () => {
  const NOW = new Date("2026-06-20T12:00:00Z");

  it("returns null when sample was delivered very recently", () => {
    const delivered = new Date(NOW.getTime() - 1 * DAY_MS);
    expect(dueNudge(delivered, [], NOW)).toBeNull();
  });

  it("returns null until day 7", () => {
    const delivered = new Date(NOW.getTime() - 6 * DAY_MS);
    expect(dueNudge(delivered, [], NOW)).toBeNull();
  });

  it("fires the 7d nudge at exactly day 7", () => {
    const delivered = new Date(NOW.getTime() - 7 * DAY_MS);
    expect(dueNudge(delivered, [], NOW)).toBe("7d");
  });

  it("still fires the 7d nudge at day 10 (haven't reached 14d yet)", () => {
    const delivered = new Date(NOW.getTime() - 10 * DAY_MS);
    expect(dueNudge(delivered, [], NOW)).toBe("7d");
  });

  it("fires the 14d nudge at exactly day 14 when only 7d has been sent", () => {
    const delivered = new Date(NOW.getTime() - 14 * DAY_MS);
    expect(dueNudge(delivered, ["7d"], NOW)).toBe("14d");
  });

  it("returns 14d (not 7d) when both windows have elapsed and 7d wasn't sent (retroactive run)", () => {
    const delivered = new Date(NOW.getTime() - 20 * DAY_MS);
    expect(dueNudge(delivered, [], NOW)).toBe("14d");
  });

  it("returns null once both milestones have been sent", () => {
    const delivered = new Date(NOW.getTime() - 30 * DAY_MS);
    expect(dueNudge(delivered, ["7d", "14d"], NOW)).toBeNull();
  });

  it("never fires the same milestone twice", () => {
    const delivered = new Date(NOW.getTime() - 7 * DAY_MS);
    expect(dueNudge(delivered, ["7d"], NOW)).toBeNull();
  });
});

describe("SAMPLE_NUDGE_MILESTONES", () => {
  it("declares 7d and 14d in order", () => {
    expect(SAMPLE_NUDGE_MILESTONES).toEqual(["7d", "14d"]);
  });
});
