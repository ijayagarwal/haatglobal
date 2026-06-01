/**
 * FX arbitrage buffer — Plan P4.C070.
 *
 * The buffer hides FX spread between order time and payout time;
 * Build Spec §8.2 caps it at 5%. Tests pin the bps math + the
 * boundary clamps.
 */

import { describe, expect, it } from "vitest";
import {
  applyFxBuffer,
  clampBps,
  FX_BUFFER_DEFAULT_BPS,
  fxBufferDelta,
} from "@/lib/pricing/fx-buffer";

describe("applyFxBuffer", () => {
  it("no-op at 0 bps", () => {
    expect(applyFxBuffer(1_000, 0)).toBe(1_000);
  });

  it("adds 2% at default 200 bps", () => {
    // 100_00 × 1.02 = 102_00 exactly
    expect(applyFxBuffer(100_00, 200)).toBe(102_00);
  });

  it("default arg matches FX_BUFFER_DEFAULT_BPS (200bps)", () => {
    expect(applyFxBuffer(100_00)).toBe(100_00 + 200);
  });

  it("rounds UP (ceiling) — never short-changes the seller side", () => {
    // 1 × 1.02 = 1.02 → ceiling = 2 minor units
    expect(applyFxBuffer(1, 200)).toBe(2);
    // 3 × 1.005 = 3.015 → ceiling = 4 (1bp ≈ 0.0001 doesn't matter
    // here; we test the ceil behaviour explicitly with 50bps)
    expect(applyFxBuffer(3, 50)).toBe(4);
  });

  it("respects the 500 bps cap (§8.2 ≤5%)", () => {
    // Even passing 1000bps, we cap at 500bps = 5%
    expect(applyFxBuffer(100_00, 1_000)).toBe(applyFxBuffer(100_00, 500));
  });

  it("treats non-finite inputs (NaN / Infinity) as default", () => {
    // Non-finite bps falls through clampBps' Number.isFinite gate to
    // the default — safer than picking MAX (which would silently
    // double-up the buyer's bill on a config typo).
    expect(applyFxBuffer(100_00, Number.NaN)).toBe(applyFxBuffer(100_00, FX_BUFFER_DEFAULT_BPS));
    expect(applyFxBuffer(100_00, Infinity)).toBe(applyFxBuffer(100_00, FX_BUFFER_DEFAULT_BPS));
  });
});

describe("fxBufferDelta", () => {
  it("returns just the buffer add-on", () => {
    expect(fxBufferDelta(100_00, 200)).toBe(200);
  });

  it("is 0 at 0 bps", () => {
    expect(fxBufferDelta(100_00, 0)).toBe(0);
  });
});

describe("clampBps", () => {
  it("passes valid values through", () => {
    expect(clampBps(0)).toBe(0);
    expect(clampBps(200)).toBe(200);
    expect(clampBps(500)).toBe(500);
  });

  it("clamps below zero to zero", () => {
    expect(clampBps(-50)).toBe(0);
  });

  it("clamps above 500 to 500", () => {
    expect(clampBps(1_000)).toBe(500);
  });

  it("floors fractional bps", () => {
    expect(clampBps(199.7)).toBe(199);
  });

  it("returns default on NaN", () => {
    expect(clampBps(Number.NaN)).toBe(FX_BUFFER_DEFAULT_BPS);
  });
});
