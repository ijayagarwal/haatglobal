import { describe, expect, it } from "vitest";
import {
  type DiscountContext,
  type DiscountRule,
  evaluateDiscount,
  generateCode,
  normalizeCode,
  percentOff,
} from "@/lib/offers/discount-math";

const ctx = (over: Partial<DiscountContext> = {}): DiscountContext => ({
  subtotalMinor: 10_000, // ₹100.00 / $100.00 in minor units
  currency: "USD",
  userId: "user-1",
  buyerPaidOrderCount: 0,
  totalRedemptions: 0,
  userRedemptions: 0,
  ...over,
});

const percent = (over: Partial<DiscountRule> = {}): DiscountRule => ({
  kind: "percent",
  value: 10,
  ...over,
});

describe("percentOff", () => {
  it("rounds down so a discount never exceeds what was advertised", () => {
    expect(percentOff(1999, 10)).toBe(199); // 199.9 → 199
    expect(percentOff(10_000, 15)).toBe(1500);
    expect(percentOff(1, 50)).toBe(0);
  });
});

describe("evaluateDiscount — happy paths", () => {
  it("applies a percent discount", () => {
    expect(evaluateDiscount(percent({ value: 20 }), ctx())).toEqual({
      ok: true,
      amountMinor: 2000,
    });
  });

  it("applies a fixed discount in a matching currency", () => {
    const rule: DiscountRule = { kind: "fixed", value: 1500, currency: "USD" };
    expect(evaluateDiscount(rule, ctx())).toEqual({ ok: true, amountMinor: 1500 });
  });

  it("caps a percent discount at maxDiscountMinor", () => {
    const rule = percent({ value: 50, maxDiscountMinor: 1000 });
    expect(evaluateDiscount(rule, ctx())).toEqual({ ok: true, amountMinor: 1000 });
  });

  it("never discounts more than the subtotal", () => {
    const rule: DiscountRule = { kind: "fixed", value: 999_999, currency: "USD" };
    expect(evaluateDiscount(rule, ctx({ subtotalMinor: 5000 }))).toEqual({
      ok: true,
      amountMinor: 5000,
    });
  });
});

describe("evaluateDiscount — rejections", () => {
  it("rejects an inactive code", () => {
    const r = evaluateDiscount(percent({ active: false }), ctx());
    expect(r.ok === false && r.reason).toBe("inactive");
  });

  it("rejects before the window opens and after it closes", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    const early = evaluateDiscount(percent({ startsAt: new Date("2026-07-01") }), ctx({ now }));
    expect(early.ok === false && early.reason).toBe("not_started");
    const late = evaluateDiscount(percent({ endsAt: new Date("2026-01-01") }), ctx({ now }));
    expect(late.ok === false && late.reason).toBe("expired");
  });

  it("rejects a fixed code in the wrong currency rather than handing out 6x", () => {
    const rule: DiscountRule = { kind: "fixed", value: 50_000, currency: "INR" };
    const r = evaluateDiscount(rule, ctx({ currency: "USD" }));
    expect(r.ok === false && r.reason).toBe("currency_mismatch");
  });

  it("applies a percent code in any currency (no denomination to mismatch)", () => {
    expect(evaluateDiscount(percent(), ctx({ currency: "GBP" })).ok).toBe(true);
  });

  it("enforces the subtotal minimum", () => {
    const rule = percent({ minSubtotalMinor: 20_000 });
    const r = evaluateDiscount(rule, ctx({ subtotalMinor: 10_000 }));
    expect(r.ok === false && r.reason).toBe("below_minimum");
  });

  it("gates newBuyersOnly on prior paid orders", () => {
    const rule = percent({ newBuyersOnly: true });
    expect(evaluateDiscount(rule, ctx({ buyerPaidOrderCount: 0 })).ok).toBe(true);
    const r = evaluateDiscount(rule, ctx({ buyerPaidOrderCount: 1 }));
    expect(r.ok === false && r.reason).toBe("not_new_buyer");
  });

  it("keeps a personal code to its owner", () => {
    const rule = percent({ assignedUserId: "user-9" });
    const r = evaluateDiscount(rule, ctx({ userId: "user-1" }));
    expect(r.ok === false && r.reason).toBe("not_yours");
    expect(evaluateDiscount(rule, ctx({ userId: "user-9" })).ok).toBe(true);
  });

  it("stops at the global redemption cap", () => {
    const rule = percent({ maxRedemptions: 100 });
    expect(evaluateDiscount(rule, ctx({ totalRedemptions: 99 })).ok).toBe(true);
    const r = evaluateDiscount(rule, ctx({ totalRedemptions: 100 }));
    expect(r.ok === false && r.reason).toBe("limit_reached");
  });

  it("stops at the per-user limit for a signed-in buyer", () => {
    const rule = percent({ perUserLimit: 1 });
    const r = evaluateDiscount(rule, ctx({ userRedemptions: 1 }));
    expect(r.ok === false && r.reason).toBe("already_used");
  });

  it("can't enforce a per-user limit on a guest — the total cap has to", () => {
    const rule = percent({ perUserLimit: 1 });
    expect(evaluateDiscount(rule, ctx({ userId: null, userRedemptions: 5 })).ok).toBe(true);
  });

  it("rejects a code that would take nothing off", () => {
    const r = evaluateDiscount(percent({ value: 1 }), ctx({ subtotalMinor: 50 }));
    expect(r.ok === false && r.reason).toBe("no_effect");
  });
});

describe("normalizeCode", () => {
  it("uppercases, trims, and strips inner spaces", () => {
    expect(normalizeCode("  wel come10 ")).toBe("WELCOME10");
    expect(normalizeCode("haat-5")).toBe("HAAT-5");
  });
});

describe("generateCode", () => {
  it("prefixes and reaches the requested length", () => {
    const code = generateCode("HAAT", 6, () => 0);
    expect(code.startsWith("HAAT")).toBe(true);
    expect(code).toHaveLength(10);
  });

  it("omits glyphs that are misread aloud or on screen (I, O, 0, 1)", () => {
    let seed = 0;
    const rng = () => {
      seed += 0.017;
      return seed % 1;
    };
    for (let i = 0; i < 200; i++) {
      expect(generateCode("R", 8, rng)).not.toMatch(/[IO01]/);
    }
  });
});
