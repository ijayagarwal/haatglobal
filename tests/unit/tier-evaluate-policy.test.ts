/**
 * Tier evaluation policy — Plan P5.C015.
 *
 * `evaluateTier` is the pure core of the promotion / demotion
 * automation. These tests pin every threshold so a future
 * §10 spec drift surfaces as a test break.
 */

import { describe, expect, it } from "vitest";
import type { Seller } from "@/lib/db/schema";
import { computeTier, evaluateTier, nextTierHint } from "@/lib/seller/tier";

function fixture(over: Partial<Seller> = {}): Seller {
  return {
    id: "seller-1",
    userId: "user-1",
    businessName: "Test Seller",
    businessType: null,
    tier: "new",
    gstNumber: null,
    iecCode: null,
    panNumber: null,
    panVerified: false,
    aadhaarVerified: false,
    gstVerified: false,
    iecVerified: false,
    bankAccountId: null,
    razorpayxFundAccountId: null,
    razorpayxContactId: null,
    city: null,
    state: null,
    pincode: null,
    categoryPrimary: null,
    categorySecondary: null,
    languagesSpoken: null,
    onboardingMethod: "web_self",
    onboardedByUserId: null,
    storyPublished: false,
    onboardingCompletedAt: null,
    trustScore: null,
    onTimeDeliveryRate: null,
    refundRate: null,
    avgRating: null,
    totalOrders: 0,
    totalGmvInr: 0,
    tierDemotionWarnedAt: null,
    tierDemotionWarnedTo: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...over,
  } as Seller;
}

describe("computeTier — new", () => {
  it("defaults to new on a fresh seller", () => {
    expect(computeTier(fixture())).toBe("new");
  });

  it("4 orders + identity + GST still new (need 5 orders for verified)", () => {
    expect(computeTier(fixture({ totalOrders: 4, aadhaarVerified: true, gstVerified: true }))).toBe(
      "new",
    );
  });
});

describe("computeTier — verified", () => {
  it("5 orders + Aadhaar + GST promotes to verified", () => {
    expect(computeTier(fixture({ totalOrders: 5, aadhaarVerified: true, gstVerified: true }))).toBe(
      "verified",
    );
  });

  it("PAN substitutes for Aadhaar", () => {
    expect(computeTier(fixture({ totalOrders: 5, panVerified: true, iecVerified: true }))).toBe(
      "verified",
    );
  });

  it("identity alone (no GST/IEC) stays new", () => {
    expect(computeTier(fixture({ totalOrders: 10, aadhaarVerified: true }))).toBe("new");
  });
});

describe("computeTier — trade", () => {
  it("25 orders + 4.5 rating + GST + IEC = trade", () => {
    expect(
      computeTier(
        fixture({
          totalOrders: 25,
          avgRating: 4.5,
          gstVerified: true,
          iecVerified: true,
          aadhaarVerified: true,
        }),
      ),
    ).toBe("trade");
  });

  it("rating below 4.5 — stays verified", () => {
    expect(
      computeTier(
        fixture({
          totalOrders: 30,
          avgRating: 4.4,
          gstVerified: true,
          iecVerified: true,
          aadhaarVerified: true,
        }),
      ),
    ).toBe("verified");
  });

  it("only GST (no IEC) — stays verified", () => {
    expect(
      computeTier(
        fixture({
          totalOrders: 30,
          avgRating: 4.8,
          gstVerified: true,
          iecVerified: false,
          aadhaarVerified: true,
        }),
      ),
    ).toBe("verified");
  });
});

describe("evaluateTier — promotion + demotion flags", () => {
  it("flags promotion when previous=new but next=verified", () => {
    const result = evaluateTier(
      fixture({
        tier: "new",
        totalOrders: 5,
        aadhaarVerified: true,
        gstVerified: true,
      }),
    );
    expect(result.promoted).toBe(true);
    expect(result.demoted).toBe(false);
    expect(result.changed).toBe(true);
  });

  it("flags demotion when persisted tier outranks computed tier", () => {
    const result = evaluateTier(
      fixture({ tier: "verified", totalOrders: 2, aadhaarVerified: false, gstVerified: false }),
    );
    expect(result.demoted).toBe(true);
    expect(result.promoted).toBe(false);
  });

  it("no change → flags neither", () => {
    const result = evaluateTier(fixture({ tier: "new" }));
    expect(result.changed).toBe(false);
    expect(result.promoted).toBe(false);
    expect(result.demoted).toBe(false);
  });
});

describe("nextTierHint", () => {
  it("trade returns null", () => {
    expect(
      nextTierHint(
        fixture({
          totalOrders: 30,
          avgRating: 4.8,
          gstVerified: true,
          iecVerified: true,
        }),
      ),
    ).toBeNull();
  });

  it("verified surfaces the trade gap", () => {
    const hint = nextTierHint(
      fixture({
        totalOrders: 10,
        avgRating: 4.5,
        gstVerified: true,
        iecVerified: false,
        aadhaarVerified: true,
      }),
    );
    expect(hint?.goal).toBe("trade");
    expect(hint?.sentence).toMatch(/IEC/);
  });

  it("new surfaces the verified gap", () => {
    const hint = nextTierHint(fixture({ totalOrders: 0 }));
    expect(hint?.goal).toBe("verified");
    expect(hint?.sentence).toMatch(/5 successful orders/);
  });
});
