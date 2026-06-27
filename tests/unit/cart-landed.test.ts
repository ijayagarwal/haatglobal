import { describe, expect, it } from "vitest";
import type { FxRateSnapshot } from "@/lib/fx/types";
import { calculateBundleLandedCost } from "@/lib/pricing/cart-landed";

/**
 * Per-seller bundle landed cost.
 *
 * Pin every interesting case: one-line bundle matches single-item math
 * (regression vs lib/pricing/landed-cost-pure.ts), multi-line bundles
 * pay shipping ONCE not per line, US de-minimis is bundle-summed not
 * per line, mixed HS codes sum duty correctly, fx misses propagate.
 */

const FX: FxRateSnapshot = {
  base: "INR",
  source: "mock",
  refreshedAt: "2026-05-31T00:00:00Z",
  ratesPerInrMinor: {
    INR: 1.0,
    USD: 0.012,
    EUR: 0.011,
    GBP: 0.0095,
    AED: 0.044,
    CAD: 0.0165,
    AUD: 0.0185,
    SGD: 0.0162,
  },
};

describe("calculateBundleLandedCost — one-line bundle matches single-item path", () => {
  it("GB silk shawl, qty 1", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s-1",
      buyerCountry: "GB",
      buyerCurrency: "GBP",
      fx: FX,
      lines: [
        {
          key: "p-1:",
          productId: "p-1",
          qty: 1,
          unitPriceInrMinor: 2_400_000,
          weightG: 480,
          hsCode: "621410",
        },
      ],
    });
    if (!r.ok) throw new Error("expected ok");
    // Same as landed-cost.test.ts GB scenario.
    expect(r.bundle.subtotalMinor).toBe(22_800);
    expect(r.bundle.shippingMinor).toBe(998);
    expect(r.bundle.dutyMinor).toBe(2_736);
    expect(r.bundle.taxMinor).toBe(5_307);
    expect(r.bundle.totalMinor).toBe(31_840);
    expect(r.bundle.ddp).toBe(true);
  });
});

describe("calculateBundleLandedCost — multi-line economics", () => {
  it("two lines from the same seller pay shipping ONCE on summed weight", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s-1",
      buyerCountry: "GB",
      buyerCurrency: "GBP",
      fx: FX,
      lines: [
        {
          key: "shawl",
          productId: "p-shawl",
          qty: 1,
          unitPriceInrMinor: 2_400_000,
          weightG: 480,
          hsCode: "621410",
        },
        {
          key: "scarf",
          productId: "p-scarf",
          qty: 1,
          unitPriceInrMinor: 420_000,
          weightG: 60,
          hsCode: "621410",
        },
      ],
    });
    if (!r.ok) throw new Error("expected ok");
    // Bundle weight: 480 + 60 = 540g. GB tariff: base 1050 INR + 1 × 630
    // (ceil((540-500)/500) = 1 extra packet) = 1680 INR = 168,000 paise →
    // 168,000 × 0.0095 = 1,596 pence.
    expect(r.bundle.shippingMinor).toBe(1_596);
    // Subtotal sum: 2,820,000 paise × 0.0095 = 26,790 pence.
    expect(r.bundle.subtotalMinor).toBe(26_790);
    // Per-line breakdown for the UI.
    expect(r.bundle.perLine).toHaveLength(2);
    expect(r.bundle.perLine.find((l) => l.key === "shawl")?.subtotalMinor).toBe(22_800);
    expect(r.bundle.perLine.find((l) => l.key === "scarf")?.subtotalMinor).toBe(3_990);
  });

  it("mixed HS codes sum per-line duties (one rate per line, summed)", () => {
    // GB: HS 6214 silk @ 12%, HS 6912 ceramic dinner plates @ 5%.
    const r = calculateBundleLandedCost({
      sellerId: "s-mixed",
      buyerCountry: "GB",
      buyerCurrency: "GBP",
      fx: FX,
      lines: [
        {
          key: "shawl",
          productId: "p-shawl",
          qty: 1,
          unitPriceInrMinor: 2_400_000,
          weightG: 480,
          hsCode: "621410",
        },
        {
          key: "plates",
          productId: "p-plates",
          qty: 1,
          unitPriceInrMinor: 480_000,
          weightG: 2400,
          hsCode: "691200",
        },
      ],
    });
    if (!r.ok) throw new Error("expected ok");
    // Per-line INR duties:
    //   shawl  6214 × 12% × 2,400,000 = 288,000 paise
    //   plates 6912 × 5%  × 480,000   =  24,000 paise
    //   bundle duty INR = 312,000 paise → 312,000 × 0.0095 = 2,964 pence
    expect(r.bundle.dutyMinor).toBe(2_964);
    expect(r.bundle.perLine.find((l) => l.key === "shawl")?.dutyMinor).toBe(2_736);
    expect(r.bundle.perLine.find((l) => l.key === "plates")?.dutyMinor).toBe(228); // 24,000 × 0.0095 = 228 pence
  });

  it("qty multiplies through line subtotal AND bundle weight", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s-qty",
      buyerCountry: "US",
      buyerCurrency: "USD",
      fx: FX,
      lines: [
        // 480g × 3 + 260g × 2 = 1960g. US base 1000 + ceil((1960-500)/500)=3 × 670 = 3010 INR.
        {
          key: "shawl",
          productId: "p-shawl",
          qty: 3,
          unitPriceInrMinor: 2_400_000, // above de-minimis on its own at qty 3
          weightG: 480,
          hsCode: "621410",
        },
        {
          key: "pepper",
          productId: "p-pepper",
          qty: 2,
          unitPriceInrMinor: 95_000,
          weightG: 260,
          hsCode: "090411",
        },
      ],
    });
    if (!r.ok) throw new Error("expected ok");
    // Shipping: 301,000 paise → 3,612 cents.
    expect(r.bundle.shippingMinor).toBe(3_612);
    // Subtotal INR: 7,200,000 + 190,000 = 7,390,000 paise → 88,680 cents.
    expect(r.bundle.subtotalMinor).toBe(88_680);
    // Duty: shawl 6214 @ 5% on 7,200,000 = 360,000; pepper 0% on 190,000 = 0.
    //   → 360,000 paise → 4,320 cents.
    expect(r.bundle.dutyMinor).toBe(4_320);
  });
});

describe("calculateBundleLandedCost — US de-minimis is bundle-summed", () => {
  it("two small US lines (each under) still owe duty because bundle clears $800", () => {
    // 3,500,000 paise × 0.012 = $420 per line; bundle = $840 → over $800.
    const r = calculateBundleLandedCost({
      sellerId: "s-1",
      buyerCountry: "US",
      buyerCurrency: "USD",
      fx: FX,
      lines: [
        {
          key: "a",
          productId: "a",
          qty: 1,
          unitPriceInrMinor: 3_500_000,
          weightG: 400,
          hsCode: "621410",
        },
        {
          key: "b",
          productId: "b",
          qty: 1,
          unitPriceInrMinor: 3_500_000,
          weightG: 400,
          hsCode: "621410",
        },
      ],
    });
    if (!r.ok) throw new Error("expected ok");
    // Bundle subtotal 7,000,000 paise — over de-minimis 6,800,000.
    // Duty: 7,000,000 × 5% = 350,000 paise → 4,200 cents.
    expect(r.bundle.dutyMinor).toBe(4_200);
  });

  it("two genuinely small US lines (bundle under) → de-minimis zeros duty", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s-2",
      buyerCountry: "US",
      buyerCurrency: "USD",
      fx: FX,
      lines: [
        {
          key: "a",
          productId: "a",
          qty: 1,
          unitPriceInrMinor: 2_000_000, // ~$240
          weightG: 200,
          hsCode: "621410",
        },
        {
          key: "b",
          productId: "b",
          qty: 1,
          unitPriceInrMinor: 2_000_000, // ~$240; bundle ~$480 (under $800)
          weightG: 200,
          hsCode: "621410",
        },
      ],
    });
    if (!r.ok) throw new Error("expected ok");
    expect(r.bundle.dutyMinor).toBe(0);
    expect(r.bundle.taxMinor).toBe(0);
    expect(r.bundle.notes.some((n) => n.includes("de-minimis"))).toBe(true);
  });
});

describe("calculateBundleLandedCost — guard rails", () => {
  it("misses on empty bundle", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s",
      buyerCountry: "US",
      buyerCurrency: "USD",
      fx: FX,
      lines: [],
    });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("empty");
  });

  it("misses on missing weight", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s",
      buyerCountry: "US",
      buyerCurrency: "USD",
      fx: FX,
      lines: [
        {
          key: "a",
          productId: "a",
          qty: 1,
          unitPriceInrMinor: 100_000,
          weightG: 0,
          hsCode: "621410",
        },
      ],
    });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("missing_weight");
  });

  it("misses on missing HS code", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s",
      buyerCountry: "US",
      buyerCurrency: "USD",
      fx: FX,
      lines: [
        {
          key: "a",
          productId: "a",
          qty: 1,
          unitPriceInrMinor: 100_000,
          weightG: 200,
          hsCode: null,
        },
      ],
    });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("missing_hs_code");
  });

  it("ships an out-of-list destination on a fallback rate (non-DDP)", () => {
    const r = calculateBundleLandedCost({
      sellerId: "s",
      buyerCountry: "ZW",
      buyerCurrency: "USD",
      fx: FX,
      lines: [
        {
          key: "a",
          productId: "a",
          qty: 1,
          unitPriceInrMinor: 100_000,
          weightG: 200,
          hsCode: "621410",
        },
      ],
    });
    if (!r.ok) throw new Error("expected a fallback quote");
    expect(r.bundle.ddp).toBe(false);
    expect(r.bundle.shippingMinor).toBeGreaterThan(0);
  });
});
