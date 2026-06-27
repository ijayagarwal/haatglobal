import { describe, expect, it } from "vitest";
import { convertInrMinor } from "@/lib/fx/rates";
import type { FxRateSnapshot } from "@/lib/fx/types";
import { calculateLandedCostPure, type LandedCostPureInput } from "@/lib/pricing/landed-cost-pure";

/**
 * 5 scenarios per Plan P3.C035 spec: deterministic landed-cost output
 * across the seeded catalogue's HS chapters + the eight supported
 * destinations. Math runs against the hardcoded FX sheet + mock duty
 * + mock logistics so results are pinned and any drift in either side
 * surfaces here loudly.
 */

const FX_FIXTURE: FxRateSnapshot = {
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

// Helper to build a typical product fixture from the seeded catalogue.
function fixture(overrides: Partial<LandedCostPureInput["product"]> = {}) {
  return {
    product: {
      id: "p-1",
      status: "published",
      basePriceInr: 2_400_000, // ₹24,000 (Banarasi shawl)
      weightG: 480,
      hsCode: "621410", // silk shawl
      ...overrides,
    },
    variants: [],
    qty: 1,
    buyerCountry: "US",
    buyerCurrency: "USD",
    fx: FX_FIXTURE,
  } satisfies LandedCostPureInput;
}

describe("calculateLandedCostPure — happy paths across destinations", () => {
  it("US: ₹24,000 silk shawl, qty 1, in USD — under de-minimis so zero duty", () => {
    const r = calculateLandedCostPure(fixture());
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected ok");
    expect(r.quote.currency).toBe("USD");
    expect(r.quote.ddp).toBe(true);
    expect(r.quote.breakdown.length).toBeGreaterThanOrEqual(2);
    // Numbers (paise → USD cents via 0.012):
    //   subtotal: 2,400,000 paise × 0.012 = 28,800 cents  ($288.00 — under $800 de-minimis)
    //   shipping: 1000 INR base (480g ≤ 500g) = 100,000 paise → 1,200 cents
    //   duty: 0 (de-minimis short-circuit)
    //   tax: 0
    //   total INR: 2,500,000 paise → 30,000 cents
    expect(r.quote.subtotalMinor).toBe(28_800);
    expect(r.quote.shippingMinor).toBe(1_200);
    expect(r.quote.dutyMinor).toBe(0);
    expect(r.quote.taxMinor).toBe(0);
    expect(r.quote.totalMinor).toBe(30_000);
    expect(r.quote.etaBusinessDays).toEqual([5, 9]);
    expect(r.quote.notes.some((n) => n.includes("de-minimis"))).toBe(true);
  });

  it("US above de-minimis: ₹70,000 silk shawl owes 5% duty", () => {
    // ₹70,000 = ~$840 — clears the $800 threshold; duty + tax apply.
    const r = calculateLandedCostPure({
      ...fixture({ basePriceInr: 7_000_000 }),
    });
    if (!r.ok) throw new Error("expected ok");
    // subtotal: 7,000,000 × 0.012 = 84,000 cents
    // shipping: 1,200 cents
    // duty US 6214 @ 5%: 350,000 paise × 0.012 = 4,200 cents
    // tax: 0 (no federal VAT)
    // total INR: 7,000,000 + 100,000 + 350,000 = 7,450,000 → 89,400 cents
    expect(r.quote.subtotalMinor).toBe(84_000);
    expect(r.quote.dutyMinor).toBe(4_200);
    expect(r.quote.taxMinor).toBe(0);
    expect(r.quote.totalMinor).toBe(89_400);
  });

  it("GB: silk shawl ships to the UK in GBP with VAT", () => {
    const r = calculateLandedCostPure({ ...fixture(), buyerCountry: "GB", buyerCurrency: "GBP" });
    if (!r.ok) throw new Error("expected ok");
    // GB silk shawl 6214 → 12% duty + 20% VAT.
    //   subtotal: 2,400,000 paise × 0.0095 = 22,800 pence
    //   shipping: 1050 INR base = 105,000 paise → 998 pence (round)
    //   duty: 0.12 × 2,400,000 = 288,000 paise → 2,736 pence
    //   vatable: 2,400,000 + 105,000 + 288,000 = 2,793,000 paise
    //   tax: 0.20 × 2,793,000 = 558,600 paise → 5,307 pence (5306.7 → 5307)
    //   total INR: 5,151,600 paise → 48,940 pence (48,940.2 → 48,940)
    // total INR: 2,400,000 + 105,000 + 288,000 + 558,600 = 3,351,600 paise
    // GBP: 3,351,600 × 0.0095 = 31,840.2 → 31,840 pence (sum of parts is
    // 31,841 — the ±1 cumulative rounding the module documents).
    expect(r.quote.subtotalMinor).toBe(22_800);
    expect(r.quote.shippingMinor).toBe(998);
    expect(r.quote.dutyMinor).toBe(2_736);
    expect(r.quote.taxMinor).toBe(5_307);
    expect(r.quote.totalMinor).toBe(31_840);
    expect(r.quote.ddp).toBe(true);
    expect(r.quote.notes.length).toBeGreaterThan(0);
  });

  it("SG: pepper (HS 0904) is duty-free + GST", () => {
    const r = calculateLandedCostPure({
      ...fixture({ basePriceInr: 95_000, weightG: 260, hsCode: "090411" }),
      buyerCountry: "SG",
      buyerCurrency: "SGD",
    });
    if (!r.ok) throw new Error("expected ok");
    // SG pepper: 0% duty, 9% GST on (item + shipping).
    //   subtotal: 95,000 paise × 0.0162 = 1,539 cents
    //   shipping: 800 INR base = 80,000 paise → 1,296 cents
    //   duty: 0
    //   tax: 0.09 × (95,000 + 80,000) = 15,750 paise → 255 cents
    //   total INR: 190,750 paise → 3,090 cents
    expect(r.quote.subtotalMinor).toBe(1_539);
    expect(r.quote.shippingMinor).toBe(1_296);
    expect(r.quote.dutyMinor).toBe(0);
    expect(r.quote.taxMinor).toBe(255);
    expect(r.quote.totalMinor).toBe(3_090);
    expect(r.quote.breakdown.find((l) => l.label === "Import duty")).toBeUndefined();
  });

  it("AE: blue pottery vase, AED, weight tier kicks in", () => {
    const r = calculateLandedCostPure({
      ...fixture({ basePriceInr: 620_000, weightG: 1100, hsCode: "691490" }),
      buyerCountry: "AE",
      buyerCurrency: "AED",
    });
    if (!r.ok) throw new Error("expected ok");
    // 1100g → 1 extra 500g packet (ceil((1100-500)/500) = 2 → wait, 600/500 = 1.2 → ceil = 2).
    //   shipping INR: 700 + 2 × 450 = 1600 → 160,000 paise
    //   subtotal INR: 620,000 paise
    //   AE 6914 duty 5%: 31,000 paise
    //   vatable: 620,000 + 160,000 + 31,000 = 811,000 paise
    //   tax 5%: 40,550 paise
    //   total INR: 851,550 paise
    // AED conversion at 0.044 per paise:
    //   subtotal: 620,000 × 0.044 = 27,280 fils
    //   shipping: 160,000 × 0.044 = 7,040 fils
    //   duty: 31,000 × 0.044 = 1,364 fils
    //   tax: 40,550 × 0.044 = 1,784.2 → 1,784 fils
    //   total: 851,550 × 0.044 = 37,468.2 → 37,468 fils
    expect(r.quote.subtotalMinor).toBe(27_280);
    expect(r.quote.shippingMinor).toBe(7_040);
    expect(r.quote.dutyMinor).toBe(1_364);
    expect(r.quote.taxMinor).toBe(1_784);
    expect(r.quote.totalMinor).toBe(37_468);
  });

  it("US de-minimis: a small spice order owes no duty or tax", () => {
    // US$800 = ₹66,666 at FX 0.012. 54_000 paise = ₹540 → well under the
    // de-minimis. Duty + tax must both be zero with the explanatory note.
    const r = calculateLandedCostPure({
      ...fixture({ basePriceInr: 54_000, weightG: 280, hsCode: "200599" }),
    });
    if (!r.ok) throw new Error("expected ok");
    expect(r.quote.dutyMinor).toBe(0);
    expect(r.quote.taxMinor).toBe(0);
    expect(r.quote.ddp).toBe(true);
    expect(r.quote.notes.some((n) => n.includes("de-minimis"))).toBe(true);
  });

  it("qty multiplies through subtotal + shipping (per-500g weight tier)", () => {
    // 480g × 3 = 1440g → 1 extra 500g packet beyond the first 500g.
    // base 1000 + 670 × 2 = 2340 INR shipping (since ceil((1440-500)/500) = 2).
    const r = calculateLandedCostPure({ ...fixture(), qty: 3 });
    if (!r.ok) throw new Error("expected ok");
    // subtotal: 3 × 2,400,000 = 7,200,000 paise → 86,400 cents
    expect(r.quote.subtotalMinor).toBe(86_400);
    // shipping: 234,000 paise → 2,808 cents
    expect(r.quote.shippingMinor).toBe(2_808);
    // breakdown label shows the multiplier
    expect(r.quote.breakdown[0].label).toBe("3 × Item");
  });
});

describe("calculateLandedCostPure — guard rails", () => {
  it("rejects non-integer or out-of-range quantities", () => {
    expect(calculateLandedCostPure({ ...fixture(), qty: 0 }).ok).toBe(false);
    expect(calculateLandedCostPure({ ...fixture(), qty: -1 }).ok).toBe(false);
    expect(calculateLandedCostPure({ ...fixture(), qty: 1.5 }).ok).toBe(false);
    expect(calculateLandedCostPure({ ...fixture(), qty: 100 }).ok).toBe(false);
  });

  it("misses on missing weight with a typed reason", () => {
    const r = calculateLandedCostPure({ ...fixture({ weightG: null }) });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("missing_weight");
  });

  it("misses on missing HS code", () => {
    const r = calculateLandedCostPure({ ...fixture({ hsCode: null }) });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("missing_hs_code");
  });

  it("ships an out-of-list destination on a fallback rate (non-DDP)", () => {
    const r = calculateLandedCostPure({ ...fixture(), buyerCountry: "ZW" });
    if (!r.ok) throw new Error("expected a fallback quote");
    expect(r.quote.ddp).toBe(false);
  });

  it("misses on a drafted (unpublished) product", () => {
    const r = calculateLandedCostPure({ ...fixture({ status: "draft" }) });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("product_unavailable");
  });

  it("requires a variantId when the product has variants", () => {
    const r = calculateLandedCostPure({
      ...fixture(),
      variants: [
        { id: "v1", priceDeltaInr: 0, available: true, stock: 5 },
        { id: "v2", priceDeltaInr: 50_000, available: true, stock: 2 },
      ],
    });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("variant_required");
  });

  it("applies the variant priceDelta to subtotal when one is picked", () => {
    const r = calculateLandedCostPure({
      ...fixture(),
      variants: [
        { id: "v1", priceDeltaInr: 0, available: true, stock: 5 },
        { id: "v2", priceDeltaInr: 50_000, available: true, stock: 2 }, // +₹500
      ],
      variantId: "v2",
    });
    if (!r.ok) throw new Error("expected ok");
    // base ₹24,000 + ₹500 = ₹24,500 → 2,450,000 paise → 29,400 cents in USD.
    expect(r.quote.subtotalMinor).toBe(29_400);
  });

  it("misses when the picked variant is sold out for the requested qty", () => {
    const r = calculateLandedCostPure({
      ...fixture(),
      qty: 3,
      variants: [{ id: "v1", priceDeltaInr: 0, available: true, stock: 2 }],
      variantId: "v1",
    });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("variant_unavailable");
  });
});

describe("convertInrMinor — FX guard rails", () => {
  it("returns INR unchanged when the target is INR", () => {
    expect(convertInrMinor(2_400_000, "INR", FX_FIXTURE)).toBe(2_400_000);
  });

  it("rounds to the nearest minor unit", () => {
    // 1 paisa × 0.012 = 0.012 cents → round to 0; 100 paise × 0.012 = 1.2 → round to 1.
    expect(convertInrMinor(1, "USD", FX_FIXTURE)).toBe(0);
    expect(convertInrMinor(100, "USD", FX_FIXTURE)).toBe(1);
  });

  it("throws on a currency outside the snapshot", () => {
    expect(() => convertInrMinor(100, "ZAR" as never, FX_FIXTURE)).toThrow(
      /Unsupported FX target currency/,
    );
  });
});
