/**
 * GST TCS math — Plan P4.C080.
 *
 * Pins the 1%-of-taxable-supply rule from Build Spec §16.2 / GST §52.
 * Ceiling rounding + 10% safety cap matter; both are tested.
 */

import { describe, expect, it } from "vitest";
import { GST_TCS_BPS, tcsMinor, tcsRateLabel } from "@/lib/tax/tcs";

describe("tcsMinor", () => {
  it("0 on non-positive input", () => {
    expect(tcsMinor(0)).toBe(0);
    expect(tcsMinor(-1)).toBe(0);
  });

  it("1% of ₹100 = ₹1 (10_000 paise → 100 paise)", () => {
    expect(tcsMinor(10_000)).toBe(100);
  });

  it("rounds UP — never under-collects vs the statutory rate", () => {
    // 1% of 1 paisa = 0.01 → ceiling = 1
    expect(tcsMinor(1)).toBe(1);
    // 1% of 13 paise = 0.13 → ceiling = 1
    expect(tcsMinor(13)).toBe(1);
  });

  it("caps at 10% — guards against a config typo over-deducting", () => {
    expect(tcsMinor(10_000, 5_000)).toBe(tcsMinor(10_000, 1_000));
  });

  it("default arg matches GST_TCS_BPS (100)", () => {
    expect(tcsMinor(10_000)).toBe(tcsMinor(10_000, GST_TCS_BPS));
  });

  it("0 bps disables the deduction", () => {
    expect(tcsMinor(10_000, 0)).toBe(0);
  });
});

describe("tcsRateLabel", () => {
  it("renders bps as a percentage with 2 decimals", () => {
    expect(tcsRateLabel(100)).toBe("1.00%");
    expect(tcsRateLabel(150)).toBe("1.50%");
  });
});

describe("GST_TCS_BPS", () => {
  it("is 100bps — the §52 / Notification 52/2018 contract", () => {
    expect(GST_TCS_BPS).toBe(100);
  });
});
