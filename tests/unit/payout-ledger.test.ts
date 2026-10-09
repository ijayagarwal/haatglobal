/**
 * Payout ledger — what each escrow hold pays its seller.
 *
 * Current holds pay the INR figure fixed at order time, untouched. Legacy
 * holds (sold before the seller-price model) settle under the 8% terms they
 * were sold on. Stage classification drives both payouts screens.
 */

import { describe, expect, it } from "vitest";
import type { FxRateSnapshot } from "@/lib/fx/types";
import {
  holdPayout,
  holdStage,
  LEGACY_COMMISSION_BPS,
  sumPayouts,
} from "@/lib/payouts/ledger-pure";

const fx: FxRateSnapshot = {
  // 1 INR paisa → 0.0106 US cents (₹94.34 per $).
  ratesPerInrMinor: { USD: 0.0106, GBP: 0.00802 } as FxRateSnapshot["ratesPerInrMinor"],
  refreshedAt: "2026-06-28T00:00:00.000Z",
} as FxRateSnapshot;

describe("holdPayout", () => {
  it("pays a current hold's fixed INR figure exactly, regardless of FX", () => {
    const p = holdPayout(
      {
        pricingModel: "seller_price",
        sellerPayoutInrMinor: 1_234_500,
        amountMinor: 99_999,
        currency: "USD",
        legacyGoodsInrMinor: 0,
      },
      fx,
    );
    expect(p).toEqual({ model: "seller_price", payoutInrMinor: 1_234_500, commissionInrMinor: 0 });
  });

  it("settles a legacy hold at FX less the 8% commission on goods", () => {
    const p = holdPayout(
      {
        pricingModel: null,
        sellerPayoutInrMinor: null,
        amountMinor: 10_600, // $106.00 → ₹10,000
        currency: "USD",
        legacyGoodsInrMinor: 900_000, // ₹9,000 of goods
      },
      fx,
    );
    expect(LEGACY_COMMISSION_BPS).toBe(800);
    expect(p.model).toBe("legacy");
    expect(p.commissionInrMinor).toBe(72_000); // 8% of ₹9,000
    expect(p.payoutInrMinor).toBe(1_000_000 - 72_000);
  });

  it("an INR legacy hold needs no conversion", () => {
    const p = holdPayout(
      {
        pricingModel: null,
        sellerPayoutInrMinor: null,
        amountMinor: 110_000,
        currency: "INR",
        legacyGoodsInrMinor: 100_000,
      },
      fx,
    );
    expect(p.payoutInrMinor).toBe(110_000 - 8_000);
  });

  it("sums a seller's holds", () => {
    expect(
      sumPayouts([
        { model: "seller_price", payoutInrMinor: 500, commissionInrMinor: 0 },
        { model: "legacy", payoutInrMinor: 920, commissionInrMinor: 80 },
      ]),
    ).toEqual({ payoutInrMinor: 1420, commissionInrMinor: 80 });
  });
});

describe("holdStage", () => {
  const base = { releaseAt: null, payoutId: null, frozenAt: null };
  it("walks the pipeline in order", () => {
    expect(holdStage({ ...base, status: "held" })).toBe("in_transit");
    expect(holdStage({ ...base, status: "held", releaseAt: new Date() })).toBe("in_window");
    expect(holdStage({ ...base, status: "released" })).toBe("ready");
    expect(holdStage({ ...base, status: "released", payoutId: "p1" })).toBe("paid_out");
    expect(holdStage({ ...base, status: "refunded" })).toBe("refunded");
  });

  it("a frozen hold is frozen until it's paid or refunded", () => {
    expect(holdStage({ ...base, status: "released", frozenAt: new Date() })).toBe("frozen");
    expect(holdStage({ ...base, status: "held", frozenAt: new Date() })).toBe("frozen");
  });
});
