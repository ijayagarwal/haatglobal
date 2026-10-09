/**
 * Marketplace economics — the seller-price model.
 *
 *   list price  = seller price + haat margin (25%), rounded up to the rupee
 *   seller paid = seller price × qty (+ logistics pass-through)
 *   ambassador  = commission on the seller price, scaled by any discount
 *
 * These numbers are money; every rounding rule is pinned here.
 */

import { describe, expect, it } from "vitest";
import { discountShareOf, settleBundle } from "@/lib/orders/settlement";
import {
  commissionOnGoods,
  effectiveSellerPrice,
  listPriceFromSellerPrice,
  priceBreakdown,
  sellerPriceFromListPrice,
} from "@/lib/pricing/markup";
import {
  bpsLabel,
  checkEconomicsInvariants,
  DEFAULT_AMBASSADORS,
  DEFAULT_PRICING,
  DEFAULT_SHIPPING,
  resolveSection,
} from "@/lib/settings/schema";

describe("listPriceFromSellerPrice", () => {
  it("adds 25% and lands on a whole rupee", () => {
    expect(listPriceFromSellerPrice(100_000, 2500)).toBe(125_000); // ₹1,000 → ₹1,250
    expect(listPriceFromSellerPrice(99_900, 2500)).toBe(124_900); // ₹999 → ₹1,248.75 → ₹1,249
    expect(listPriceFromSellerPrice(240_000_0, 2500)).toBe(300_000_0); // ₹24,000 → ₹30,000
  });

  it("rounds UP, so haat's margin is never under the stated rate", () => {
    for (const seller of [101, 9_900, 12_345, 777_700, 1_234_500]) {
      const list = listPriceFromSellerPrice(seller, 2500);
      expect(list % 100).toBe(0);
      expect(list).toBeGreaterThanOrEqual(seller * 1.25);
      expect(list - seller * 1.25).toBeLessThan(100);
    }
  });

  it("is the identity at 0% and handles negative variant deltas", () => {
    expect(listPriceFromSellerPrice(50_000, 0)).toBe(50_000);
    expect(listPriceFromSellerPrice(-5_000, 2500)).toBe(-6_200); // ceil(−62.5) = −62
    expect(listPriceFromSellerPrice(0, 2500)).toBe(0);
  });

  it("sellerPriceFromListPrice never overpays a seller", () => {
    for (const seller of [9_900, 99_900, 100_000, 123_400]) {
      const list = listPriceFromSellerPrice(seller, 2500);
      expect(sellerPriceFromListPrice(list, 2500)).toBeGreaterThanOrEqual(seller);
      expect(sellerPriceFromListPrice(list, 2500) * 1.25).toBeLessThanOrEqual(list);
    }
  });

  it("explains the split for the seller editor", () => {
    expect(priceBreakdown(100_000, 2500)).toEqual({
      sellerInrMinor: 100_000,
      listInrMinor: 125_000,
      marginInrMinor: 25_000,
    });
  });

  it("a legacy row's only price is the seller's price", () => {
    expect(effectiveSellerPrice(null, 80_000)).toBe(80_000);
    expect(effectiveSellerPrice(80_000, 100_000)).toBe(80_000);
    expect(effectiveSellerPrice(null, null)).toBeNull();
  });
});

describe("commissionOnGoods", () => {
  it("pays 15% of the seller price", () => {
    expect(commissionOnGoods({ sellerGoodsInrMinor: 100_000, commissionBps: 1500 })).toBe(15_000);
  });

  it("scales down with a discount and rounds down", () => {
    expect(
      commissionOnGoods({ sellerGoodsInrMinor: 100_000, commissionBps: 1500, discountShare: 0.1 }),
    ).toBe(13_500);
    expect(commissionOnGoods({ sellerGoodsInrMinor: 333, commissionBps: 1500 })).toBe(49);
    expect(
      commissionOnGoods({ sellerGoodsInrMinor: 100_000, commissionBps: 1500, discountShare: 5 }),
    ).toBe(0);
  });
});

describe("settleBundle", () => {
  const lines = [
    { qty: 2, listUnitInrMinor: 125_000, sellerUnitInrMinor: 100_000 },
    {
      qty: 1,
      listUnitInrMinor: 62_500,
      sellerUnitInrMinor: 50_000,
      resaleMarginUnitInrMinor: 20_000,
    },
  ];

  it("pays the seller their own price plus logistics while they ship DDP", () => {
    const s = settleBundle({
      lines,
      shippingInrMinor: 167_000,
      dutyInrMinor: 10_000,
      taxInrMinor: 5_000,
      passThroughLogistics: true,
    });
    expect(s.goodsSellerInrMinor).toBe(250_000);
    expect(s.goodsListInrMinor).toBe(312_500);
    expect(s.resaleMarginInrMinor).toBe(20_000);
    expect(s.sellerPayoutInrMinor).toBe(250_000 + 167_000 + 10_000 + 5_000);
    expect(s.platformMarginInrMinor).toBe(62_500);
  });

  it("keeps logistics with haat once haat books the courier", () => {
    const s = settleBundle({
      lines,
      shippingInrMinor: 167_000,
      dutyInrMinor: 0,
      taxInrMinor: 0,
      passThroughLogistics: false,
    });
    expect(s.sellerPayoutInrMinor).toBe(250_000);
  });

  it("discount share is bounded", () => {
    expect(discountShareOf(1_000, 10_000)).toBe(0.1);
    expect(discountShareOf(20_000, 10_000)).toBe(1);
    expect(discountShareOf(500, 0)).toBe(0);
  });
});

describe("settings schema", () => {
  it("defaults are the documented business numbers", () => {
    expect(DEFAULT_PRICING.markupBps).toBe(2500);
    expect(DEFAULT_AMBASSADORS.commissionBps).toBe(1500);
    expect(DEFAULT_SHIPPING.rates.IN.baseInr).toBe(100);
    expect(DEFAULT_SHIPPING.rates.US).toEqual({
      baseInr: 1000,
      per500gInr: 670,
      etaMin: 5,
      etaMax: 9,
    });
  });

  it("merges a partial stored document over the defaults", () => {
    expect(resolveSection("ambassadors", { commissionBps: 1200 })).toEqual({
      ...DEFAULT_AMBASSADORS,
      commissionBps: 1200,
    });
  });

  it("drops only the invalid fields of a malformed document", () => {
    const r = resolveSection("ambassadors", { commissionBps: 999_999, cookieDays: 45 });
    expect(r.commissionBps).toBe(DEFAULT_AMBASSADORS.commissionBps);
    expect(r.cookieDays).toBe(45);
    expect(resolveSection("pricing", "garbage")).toEqual(DEFAULT_PRICING);
  });

  it("refuses an ambassador commission above haat's margin", () => {
    expect(checkEconomicsInvariants({ markupBps: 2500 }, DEFAULT_AMBASSADORS)).toBeNull();
    expect(
      checkEconomicsInvariants(
        { markupBps: 1000 },
        { ...DEFAULT_AMBASSADORS, commissionBps: 1500 },
      ),
    ).toMatch(/can't exceed/);
  });

  it("labels basis points as percentages", () => {
    expect(bpsLabel(2500)).toBe("25%");
    expect(bpsLabel(1250)).toBe("12.5%");
  });
});
