/**
 * Platform commission math — Plan P4.C075.
 *
 * Flat 800 bps (8%) at MVP. Tests pin the rounding contract +
 * the safety cap so a future config typo can't accidentally
 * deduct half the seller's earnings.
 */

import { describe, expect, it } from "vitest";
import {
  commissionMinor,
  commissionRateLabel,
  HAAT_COMMISSION_BPS,
  netInrMinor,
} from "@/lib/seller/commission";

describe("commissionMinor", () => {
  it("returns 0 on zero or negative input", () => {
    expect(commissionMinor(0)).toBe(0);
    expect(commissionMinor(-100)).toBe(0);
  });

  it("8% of ₹100 (10_000 paise) = ₹8 (800 paise)", () => {
    expect(commissionMinor(10_000)).toBe(800);
  });

  it("rounds UP (ceiling) — never under-deducts vs the stated rate", () => {
    // 8% of 1 paisa = 0.08 → ceiling = 1 paisa
    expect(commissionMinor(1)).toBe(1);
    // 8% of 13 paise = 1.04 → ceiling = 2
    expect(commissionMinor(13)).toBe(2);
  });

  it("caps at 50% — guards against a config typo doubling fees", () => {
    expect(commissionMinor(10_000, 10_000)).toBe(commissionMinor(10_000, 5_000));
  });

  it("default arg matches HAAT_COMMISSION_BPS (800)", () => {
    expect(commissionMinor(10_000)).toBe(commissionMinor(10_000, HAAT_COMMISSION_BPS));
  });

  it("0 bps → no commission", () => {
    expect(commissionMinor(10_000, 0)).toBe(0);
  });
});

describe("netInrMinor", () => {
  it("8% off ₹100 = ₹92 net", () => {
    expect(netInrMinor(10_000)).toBe(9_200);
  });

  it("gross - commission across the spec rate", () => {
    const gross = 50_000;
    expect(netInrMinor(gross)).toBe(gross - commissionMinor(gross));
  });
});

describe("commissionRateLabel", () => {
  it("formats whole percentages without decimals", () => {
    expect(commissionRateLabel(800)).toBe("8%");
    expect(commissionRateLabel(1_000)).toBe("10%");
  });

  it("formats fractional percentages with one decimal", () => {
    expect(commissionRateLabel(750)).toBe("7.5%");
  });
});
