/**
 * Quote competitiveness percentile — Plan P5.C034.
 *
 * Pins the weighted percentile math the seller sees after submit.
 * Sellers refresh + tighten based on this — so off-by-one bucket
 * boundaries directly cost a quote.
 */

import { describe, expect, it } from "vitest";
import {
  type Competitiveness,
  competitivenessOf,
  type PeerQuoteSnapshot,
} from "@/lib/rfq/competitiveness";

const self = (overrides: Partial<PeerQuoteSnapshot> = {}): PeerQuoteSnapshot => ({
  unitPriceUsdMinor: 185,
  leadTimeDays: 21,
  moq: 500,
  ...overrides,
});

/** Vitest assertion helper — narrows away the `null` branch without `!`. */
function ok(value: Competitiveness | null): Competitiveness {
  if (value === null) throw new Error("expected a competitiveness result, got null");
  return value;
}

describe("competitivenessOf", () => {
  it("returns null when no peers", () => {
    expect(competitivenessOf(self(), [])).toBeNull();
  });

  it("returns null when self has no comparable numbers", () => {
    expect(
      competitivenessOf({ unitPriceUsdMinor: null, leadTimeDays: null, moq: null }, [self()]),
    ).toBeNull();
  });

  it("returns null when peers have no comparable numbers in any matching dimension", () => {
    expect(
      competitivenessOf(self(), [
        { unitPriceUsdMinor: null, leadTimeDays: null, moq: null },
        { unitPriceUsdMinor: null, leadTimeDays: null, moq: null },
      ]),
    ).toBeNull();
  });

  it("scores a clean win at the very top of the cohort", () => {
    const result = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 50, leadTimeDays: 5, moq: 100 }), [
        self({ unitPriceUsdMinor: 500, leadTimeDays: 30, moq: 1_000 }),
        self({ unitPriceUsdMinor: 600, leadTimeDays: 45, moq: 2_000 }),
        self({ unitPriceUsdMinor: 700, leadTimeDays: 60, moq: 3_000 }),
      ]),
    );
    expect(result.score).toBe(1);
    expect(result.topPct).toBe(1);
    expect(result.label).toMatch(/Top 10%/);
  });

  it("scores a clean loss at the bottom of the cohort", () => {
    const result = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 1_000, leadTimeDays: 90, moq: 10_000 }), [
        self({ unitPriceUsdMinor: 100, leadTimeDays: 7, moq: 100 }),
        self({ unitPriceUsdMinor: 150, leadTimeDays: 10, moq: 200 }),
        self({ unitPriceUsdMinor: 200, leadTimeDays: 14, moq: 300 }),
      ]),
    );
    expect(result.score).toBe(0);
    expect(result.topPct).toBe(100);
    expect(result.label).toMatch(/Bottom quartile/);
  });

  it("scores the middle of an equal cohort as around the median", () => {
    const result = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 200, leadTimeDays: 20, moq: 500 }), [
        self({ unitPriceUsdMinor: 100, leadTimeDays: 10, moq: 250 }),
        self({ unitPriceUsdMinor: 300, leadTimeDays: 30, moq: 750 }),
      ]),
    );
    expect(result.score).toBeCloseTo(0.5, 5);
    expect(result.label).toMatch(/Around the median/);
  });

  it("weights unit price the highest (40%) — beating on price alone moves the bucket", () => {
    const priceWin = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 50, leadTimeDays: 30, moq: 500 }), [
        self({ unitPriceUsdMinor: 200, leadTimeDays: 30, moq: 500 }),
      ]),
    );
    const leadWin = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 200, leadTimeDays: 5, moq: 500 }), [
        self({ unitPriceUsdMinor: 200, leadTimeDays: 30, moq: 500 }),
      ]),
    );
    expect(priceWin.score).toBeGreaterThan(leadWin.score);
  });

  it("ignores dimensions where self or peer values are missing", () => {
    const result = ok(
      competitivenessOf(self({ moq: null }), [
        { unitPriceUsdMinor: 500, leadTimeDays: 60, moq: null },
        { unitPriceUsdMinor: 400, leadTimeDays: 45, moq: 2_000 },
      ]),
    );
    expect(result.score).toBe(1);
  });

  it("handles ties via mid-rank", () => {
    const result = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 200, leadTimeDays: 20, moq: 500 }), [
        self({ unitPriceUsdMinor: 200, leadTimeDays: 20, moq: 500 }),
      ]),
    );
    expect(result.score).toBeCloseTo(0.5, 5);
  });

  it("renders bucket boundaries correctly at 10/30/50/75", () => {
    // Top 10% — self wins every dimension against all peers.
    const top10 = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 50, leadTimeDays: 5, moq: 100 }), [
        ...Array.from({ length: 9 }, () =>
          self({ unitPriceUsdMinor: 1_000, leadTimeDays: 60, moq: 5_000 }),
        ),
      ]),
    );
    expect(top10.label).toMatch(/Top 10%/);

    // Top 30% — self wins on price but ties on other dimensions
    // (weighted score = 0.4 × 1.0 + 0.3 × 0.5 + 0.3 × 0.5 = 0.7).
    const top30 = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 50 }), [
        ...Array.from({ length: 9 }, () => self({ unitPriceUsdMinor: 1_000 })),
      ]),
    );
    expect(top30.topPct).toBeLessThanOrEqual(30);
    expect(top30.topPct).toBeGreaterThan(10);

    const median = ok(
      competitivenessOf(self({ unitPriceUsdMinor: 200 }), [
        self({ unitPriceUsdMinor: 50 }),
        self({ unitPriceUsdMinor: 500 }),
      ]),
    );
    expect(median.label).toMatch(/Around the median/);
  });

  it("treats unit price improvements as moving the percentile monotonically", () => {
    const peers = [
      self({ unitPriceUsdMinor: 100 }),
      self({ unitPriceUsdMinor: 200 }),
      self({ unitPriceUsdMinor: 300 }),
      self({ unitPriceUsdMinor: 400 }),
    ];
    const a = ok(competitivenessOf(self({ unitPriceUsdMinor: 350 }), peers));
    const b = ok(competitivenessOf(self({ unitPriceUsdMinor: 250 }), peers));
    const c = ok(competitivenessOf(self({ unitPriceUsdMinor: 150 }), peers));
    expect(b.score).toBeGreaterThan(a.score);
    expect(c.score).toBeGreaterThan(b.score);
  });
});
