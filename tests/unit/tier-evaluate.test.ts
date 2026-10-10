// @vitest-environment node
// Pure tier-evaluation logic — no DB.

import { describe, expect, it } from "vitest";
import type { Seller } from "@/lib/db/schema";
import { evaluateTier } from "@/lib/seller/tier";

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

describe("evaluateTier", () => {
  it("steady-state: a brand-new seller returns previous=next=new, changed=false", () => {
    const r = evaluateTier(blank);
    expect(r.previous).toBe("new");
    expect(r.next).toBe("new");
    expect(r.changed).toBe(false);
    expect(r.promoted).toBe(false);
    expect(r.demoted).toBe(false);
  });

  it("promotes new → verified when the underlying conditions are met", () => {
    const r = evaluateTier({
      ...blank,
      tier: "new",
      totalOrders: 5,
      aadhaarVerified: true,
      gstVerified: true,
    });
    expect(r.previous).toBe("new");
    expect(r.next).toBe("verified");
    expect(r.changed).toBe(true);
    expect(r.promoted).toBe(true);
    expect(r.demoted).toBe(false);
  });

  it("promotes verified → trade", () => {
    const r = evaluateTier({
      ...blank,
      tier: "verified",
      totalOrders: 25,
      avgRating: 4.7,
      aadhaarVerified: true,
      gstVerified: true,
      iecVerified: true,
    });
    expect(r.previous).toBe("verified");
    expect(r.next).toBe("trade");
    expect(r.promoted).toBe(true);
  });

  it("detects demotion when conditions slip (e.g. rating drop)", () => {
    const r = evaluateTier({
      ...blank,
      tier: "trade", // persisted as trade
      totalOrders: 25,
      avgRating: 4.2, // dropped below 4.5
      aadhaarVerified: true,
      gstVerified: true,
      iecVerified: true,
    });
    expect(r.previous).toBe("trade");
    expect(r.next).toBe("verified");
    expect(r.changed).toBe(true);
    expect(r.promoted).toBe(false);
    expect(r.demoted).toBe(true);
  });

  it("a verified seller with no behavioural change stays put", () => {
    const r = evaluateTier({
      ...blank,
      tier: "verified",
      totalOrders: 5,
      aadhaarVerified: true,
      gstVerified: true,
    });
    expect(r.changed).toBe(false);
  });

  it("promoted + demoted are mutually exclusive (sanity invariant)", () => {
    const verified = evaluateTier({
      ...blank,
      tier: "new",
      totalOrders: 5,
      panVerified: true,
      iecVerified: true,
    });
    expect(verified.promoted && verified.demoted).toBe(false);
  });
});
