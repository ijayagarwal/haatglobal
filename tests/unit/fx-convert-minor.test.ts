/**
 * Tests for `convertMinor` — Plan P4.C060.
 *
 * The Smart Returns router needs USD-equivalent regardless of buyer
 * currency. The pure conversion is integer math via INR as the base;
 * pin the round-trip behaviour so a future FX swap doesn't silently
 * regress.
 */

import { describe, expect, it } from "vitest";
import { convertMinor } from "@/lib/fx/rates";
import type { FxRateSnapshot } from "@/lib/fx/types";

// A deterministic snapshot — INR-base rates per target currency,
// expressed as target-minor per INR-minor.
//   1 INR ≈ 0.012 USD → 0.012 USD-minor per INR-minor
const snapshot: FxRateSnapshot = {
  base: "INR",
  source: "mock",
  refreshedAt: "2026-06-01T00:00:00Z",
  ratesPerInrMinor: {
    INR: 1,
    USD: 0.012,
    EUR: 0.011,
    GBP: 0.0095,
    AED: 0.044,
    CAD: 0.016,
    AUD: 0.018,
    SGD: 0.016,
  },
};

describe("convertMinor — identity", () => {
  it("returns the input unchanged when from === to", () => {
    expect(convertMinor(1234, "USD", "USD", snapshot)).toBe(1234);
    expect(convertMinor(1234, "INR", "INR", snapshot)).toBe(1234);
  });
});

describe("convertMinor — from INR", () => {
  it("INR → USD scales by the snapshot rate", () => {
    // 100_000 paise (₹1,000) × 0.012 = 1,200 USD-cents ($12.00)
    expect(convertMinor(100_000, "INR", "USD", snapshot)).toBe(1_200);
  });

  it("INR → EUR", () => {
    expect(convertMinor(100_000, "INR", "EUR", snapshot)).toBe(1_100);
  });
});

describe("convertMinor — to INR", () => {
  it("USD → INR divides by the snapshot rate", () => {
    // 1_200 cents / 0.012 = 100_000 paise
    expect(convertMinor(1_200, "USD", "INR", snapshot)).toBe(100_000);
  });
});

describe("convertMinor — cross-currency via INR base", () => {
  it("USD → EUR via INR", () => {
    // $12.00 (1_200 cents) → ₹1,000 (100_000 paise) → €11.00 (1_100 c)
    expect(convertMinor(1_200, "USD", "EUR", snapshot)).toBe(1_100);
  });

  it("EUR → GBP via INR", () => {
    // €11.00 → ₹1,000 → £9.50
    expect(convertMinor(1_100, "EUR", "GBP", snapshot)).toBe(950);
  });

  it("AED → SGD via INR", () => {
    // 4400 fils (AED 44) → ₹1,000 → SGD 16.00 (1_600 cents)
    expect(convertMinor(4_400, "AED", "SGD", snapshot)).toBe(1_600);
  });
});

describe("convertMinor — error paths", () => {
  it("throws on unsupported source currency", () => {
    const badSnapshot: FxRateSnapshot = {
      ...snapshot,
      ratesPerInrMinor: { ...snapshot.ratesPerInrMinor, USD: 0 },
    };
    expect(() => convertMinor(1_200, "USD", "EUR", badSnapshot)).toThrow();
  });
});
