/**
 * Tier-aware payout schedule — Plan P4.C075.
 *
 * Pins the Build Spec §10 table: new=T+10, verified=T+7, trade=T+3.
 * The "fall back to slowest on unknown tier" guard is a deliberate
 * fail-safe — never grant a faster payout than the seller has earned.
 */

import { describe, expect, it } from "vitest";
import {
  PAYOUT_WINDOW_DAYS_BY_TIER,
  payoutCycleLabel,
  payoutWindowDays,
} from "@/lib/payouts/schedule";

describe("payoutWindowDays", () => {
  it("new → 10 days (T+10)", () => {
    expect(payoutWindowDays("new")).toBe(10);
  });

  it("verified → 7 days (T+7)", () => {
    expect(payoutWindowDays("verified")).toBe(7);
  });

  it("trade → 3 days (T+3)", () => {
    expect(payoutWindowDays("trade")).toBe(3);
  });

  it("null / undefined fall back to slowest (new tier)", () => {
    expect(payoutWindowDays(null)).toBe(10);
    expect(payoutWindowDays(undefined)).toBe(10);
  });
});

describe("payoutCycleLabel", () => {
  it("formats as T+{N} days for each tier", () => {
    expect(payoutCycleLabel("new")).toBe("T+10 days");
    expect(payoutCycleLabel("verified")).toBe("T+7 days");
    expect(payoutCycleLabel("trade")).toBe("T+3 days");
  });
});

describe("PAYOUT_WINDOW_DAYS_BY_TIER", () => {
  it("table values match the spec contract", () => {
    expect(PAYOUT_WINDOW_DAYS_BY_TIER).toEqual({ new: 10, verified: 7, trade: 3 });
  });

  it("trade is strictly faster than verified is strictly faster than new", () => {
    expect(PAYOUT_WINDOW_DAYS_BY_TIER.trade).toBeLessThan(PAYOUT_WINDOW_DAYS_BY_TIER.verified);
    expect(PAYOUT_WINDOW_DAYS_BY_TIER.verified).toBeLessThan(PAYOUT_WINDOW_DAYS_BY_TIER.new);
  });
});
