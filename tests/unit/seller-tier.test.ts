// @vitest-environment node
// Pure function tests — no DB.

import { describe, expect, it } from "vitest";
import type { Seller } from "@/lib/db/schema";
import { computeTier, nextTierHint, TIER_LABELS } from "@/lib/seller/tier";

const blank: Seller = {
  id: "00000000-0000-0000-0000-000000000000",
  userId: "00000000-0000-0000-0000-000000000001",
  businessName: null,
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
  gstLutOnFile: false,
  adCode: null,
  bankFemaReady: false,
  tierDemotionWarnedAt: null,
  tierDemotionWarnedTo: null,
  tierOverrideReason: null,
  tierOverrideAt: null,
  suspendedAt: null,
  suspendedReason: null,
  city: null,
  state: null,
  pincode: null,
  categoryPrimary: null,
  categorySecondary: null,
  languagesSpoken: null,
  shipsInternationally: null,
  socialLinks: null,
  otherPlatforms: null,
  onboardingMethod: "web_self",
  onboardedByUserId: null,
  storyPublished: false,
  onboardingCompletedAt: null,
  adminApprovedAt: null,
  adminReviewNote: null,
  reviewNoteForSeller: null,
  reviewNoteForSellerAt: null,
  trustScore: null,
  onTimeDeliveryRate: null,
  refundRate: null,
  avgRating: null,
  totalOrders: 0,
  totalGmvInr: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
};

describe("computeTier", () => {
  it("a brand-new seller is at New", () => {
    expect(computeTier(blank)).toBe("new");
  });

  it("full KYC but no orders is still New", () => {
    expect(
      computeTier({
        ...blank,
        aadhaarVerified: true,
        panVerified: true,
        gstVerified: true,
        iecVerified: true,
      }),
    ).toBe("new");
  });

  it("5 orders + identity + GST promotes to Verified", () => {
    expect(
      computeTier({
        ...blank,
        totalOrders: 5,
        aadhaarVerified: true,
        gstVerified: true,
      }),
    ).toBe("verified");
  });

  it("5 orders + identity + IEC (no GST) also promotes to Verified", () => {
    expect(
      computeTier({
        ...blank,
        totalOrders: 5,
        panVerified: true,
        iecVerified: true,
      }),
    ).toBe("verified");
  });

  it("5 orders without any identity stays at New", () => {
    expect(
      computeTier({
        ...blank,
        totalOrders: 5,
        gstVerified: true,
      }),
    ).toBe("new");
  });

  it("Trade requires 25 orders, 4.5+ rating, AND both GST + IEC", () => {
    const trade: Seller = {
      ...blank,
      totalOrders: 25,
      avgRating: 4.5,
      aadhaarVerified: true,
      gstVerified: true,
      iecVerified: true,
    };
    expect(computeTier(trade)).toBe("trade");

    // Drop rating below threshold → falls to Verified
    expect(computeTier({ ...trade, avgRating: 4.4 })).toBe("verified");

    // Drop IEC → falls to Verified (still 5+ orders + GST + identity)
    expect(computeTier({ ...trade, iecVerified: false })).toBe("verified");
  });
});

describe("nextTierHint", () => {
  it("a New seller is shown the path to Verified", () => {
    const hint = nextTierHint(blank);
    expect(hint?.goal).toBe("verified");
    expect(hint?.sentence).toMatch(/haat verified unlocks at:/);
    expect(hint?.sentence).toMatch(/5 successful orders/);
    expect(hint?.sentence).toMatch(/identity verification/);
    expect(hint?.sentence).toMatch(/GSTIN or IEC/);
  });

  it("a Verified seller is shown the path to Trade", () => {
    const hint = nextTierHint({
      ...blank,
      totalOrders: 6,
      aadhaarVerified: true,
      gstVerified: true,
    });
    expect(hint?.goal).toBe("trade");
    expect(hint?.sentence).toMatch(/Trade unlocks at:/);
    expect(hint?.sentence).toMatch(/IEC on file/);
    expect(hint?.sentence).toMatch(/4\.5\+ average rating/);
  });

  it("a Trade seller has no further hint", () => {
    expect(
      nextTierHint({
        ...blank,
        totalOrders: 30,
        avgRating: 4.7,
        aadhaarVerified: true,
        gstVerified: true,
        iecVerified: true,
      }),
    ).toBeNull();
  });
});

describe("TIER_LABELS", () => {
  it("exposes the three labels we render", () => {
    expect(TIER_LABELS.new).toBe("New");
    expect(TIER_LABELS.verified).toBe("haat verified");
    expect(TIER_LABELS.trade).toBe("Trade");
  });
});
