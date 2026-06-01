/**
 * Pure-helper tests for the payout batch — Plan P4.C025.
 *
 * The DB-touching `runPayoutBatch` orchestrator is exercised against
 * the seeded DB by hand; here we pin the FX conversion + the
 * per-currency grouping that drive the source breakdown the seller
 * sees + the FIRC PDF embeds.
 */

import { describe, expect, it } from "vitest";
import type { FxRateSnapshot } from "@/lib/fx/types";
import { foreignMinorToInrMinor, groupHoldsByCurrency } from "@/lib/payouts/batch-pure";

const SNAPSHOT: FxRateSnapshot = {
  base: "INR",
  ratesPerInrMinor: {
    INR: 1,
    USD: 0.012,
    EUR: 0.011,
    GBP: 0.0095,
    AED: 0.044,
    CAD: 0.0165,
    AUD: 0.0185,
    SGD: 0.0162,
  },
  refreshedAt: "2026-06-01T00:00:00Z",
  source: "mock",
};

describe("foreignMinorToInrMinor", () => {
  it("inverts the buyer-facing FX (USD cents → INR paise)", () => {
    // 1 USD ≈ 83.33 INR (1 / 0.012). $1.00 = 100 cents → 8333 paise.
    expect(foreignMinorToInrMinor(100, "USD", SNAPSHOT)).toBe(8333);
  });

  it("returns the input unchanged for INR (no conversion)", () => {
    expect(foreignMinorToInrMinor(100, "INR", SNAPSHOT)).toBe(100);
  });

  it("rounds to the nearest paisa (no fractional minor units)", () => {
    // €1.00 = 100 cents. 1 / 0.011 ≈ 90.909. 100 * 90.909 ≈ 9090.9 → 9091.
    expect(foreignMinorToInrMinor(100, "EUR", SNAPSHOT)).toBe(9091);
  });

  it("throws on an unknown source currency", () => {
    expect(() => foreignMinorToInrMinor(100, "XXX" as never, SNAPSHOT)).toThrow(/Unsupported/);
  });

  it("throws if the snapshot's rate is zero (defensive)", () => {
    const zeroSnap: FxRateSnapshot = {
      ...SNAPSHOT,
      ratesPerInrMinor: { ...SNAPSHOT.ratesPerInrMinor, USD: 0 },
    };
    expect(() => foreignMinorToInrMinor(100, "USD", zeroSnap)).toThrow(/zero/);
  });
});

describe("groupHoldsByCurrency", () => {
  it("sums amounts per currency and collects hold ids", () => {
    const result = groupHoldsByCurrency([
      { id: "h1", amountMinor: 300_00, currency: "USD" },
      { id: "h2", amountMinor: 150_00, currency: "USD" },
      { id: "h3", amountMinor: 95_00, currency: "EUR" },
    ]);
    expect(result).toEqual([
      { currency: "EUR", amountMinor: 95_00, holdIds: ["h3"] },
      { currency: "USD", amountMinor: 450_00, holdIds: ["h1", "h2"] },
    ]);
  });

  it("preserves insertion order within a currency", () => {
    const result = groupHoldsByCurrency([
      { id: "first", amountMinor: 1, currency: "USD" },
      { id: "second", amountMinor: 2, currency: "USD" },
    ]);
    expect(result[0]?.holdIds).toEqual(["first", "second"]);
  });

  it("returns currencies in alphabetical order for stable FIRC layout", () => {
    const result = groupHoldsByCurrency([
      { id: "h1", amountMinor: 1, currency: "USD" },
      { id: "h2", amountMinor: 1, currency: "AED" },
      { id: "h3", amountMinor: 1, currency: "EUR" },
    ]);
    expect(result.map((r) => r.currency)).toEqual(["AED", "EUR", "USD"]);
  });

  it("returns an empty array for empty input", () => {
    expect(groupHoldsByCurrency([])).toEqual([]);
  });
});
