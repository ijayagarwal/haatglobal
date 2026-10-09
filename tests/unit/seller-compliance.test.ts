/**
 * Seller compliance helpers — Plan P5.C080.
 *
 * Pin the five-item checklist + the 0.80→1.0 ERS multiplier. The
 * compliance page reads this same snapshot to drive its progress
 * bar + "your listings cap at X%" line, so a wrong factor breaks
 * the page even before it breaks the listing surface.
 */

import { describe, expect, it } from "vitest";
import type { Seller } from "@/lib/db/schema";
import {
  buildComplianceSnapshot,
  complianceFactor,
  composeDisplayedErs,
} from "@/lib/seller/compliance";

const baseSeller: Seller = {
  id: "s-1",
  userId: "u-1",
  businessName: "Acme Handlooms",
  businessType: null,
  tier: "verified",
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
  tierDemotionWarnedAt: null,
  tierDemotionWarnedTo: null,
  tierOverrideReason: null,
  tierOverrideAt: null,
  suspendedAt: null,
  suspendedReason: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
};

describe("complianceFactor", () => {
  it("returns 0.80 for zero or one items", () => {
    expect(complianceFactor(0)).toBe(0.8);
    expect(complianceFactor(1)).toBe(0.8);
  });

  it("returns 0.85 for two items", () => {
    expect(complianceFactor(2)).toBe(0.85);
  });

  it("returns 0.90 for three items", () => {
    expect(complianceFactor(3)).toBe(0.9);
  });

  it("returns 0.95 for four items", () => {
    expect(complianceFactor(4)).toBe(0.95);
  });

  it("returns 1.00 only when all five items are met", () => {
    expect(complianceFactor(5)).toBe(1);
  });

  it("caps at 1.00 for over-counted state (defensive)", () => {
    expect(complianceFactor(6)).toBe(1);
  });
});

describe("buildComplianceSnapshot", () => {
  it("returns five items in canonical order", () => {
    const s = buildComplianceSnapshot(baseSeller);
    expect(s.items.map((i) => i.key)).toEqual(["iec", "gst", "lut", "ad_code", "fema_bank"]);
    expect(s.totalCount).toBe(5);
  });

  it("flags IEC + GST as externally verified, others as self-attested", () => {
    const s = buildComplianceSnapshot(baseSeller);
    expect(s.items.find((i) => i.key === "iec")?.externallyVerified).toBe(true);
    expect(s.items.find((i) => i.key === "gst")?.externallyVerified).toBe(true);
    expect(s.items.find((i) => i.key === "lut")?.externallyVerified).toBe(false);
    expect(s.items.find((i) => i.key === "ad_code")?.externallyVerified).toBe(false);
    expect(s.items.find((i) => i.key === "fema_bank")?.externallyVerified).toBe(false);
  });

  it("counts zero met for a fresh seller", () => {
    const s = buildComplianceSnapshot(baseSeller);
    expect(s.metCount).toBe(0);
    expect(s.factor).toBe(0.8);
    expect(s.fullyCompliant).toBe(false);
  });

  it("treats AD code presence (non-empty string) as met", () => {
    const s = buildComplianceSnapshot({ ...baseSeller, adCode: "6390031-7700300" });
    expect(s.items.find((i) => i.key === "ad_code")?.met).toBe(true);
    expect(s.metCount).toBe(1);
  });

  it("treats an empty AD code string as not met", () => {
    const s = buildComplianceSnapshot({ ...baseSeller, adCode: "" });
    expect(s.items.find((i) => i.key === "ad_code")?.met).toBe(false);
  });

  it("marks fully compliant + factor=1.0 when everything is set", () => {
    const s = buildComplianceSnapshot({
      ...baseSeller,
      iecVerified: true,
      gstVerified: true,
      gstLutOnFile: true,
      adCode: "6390031-7700300",
      bankFemaReady: true,
    });
    expect(s.metCount).toBe(5);
    expect(s.factor).toBe(1);
    expect(s.fullyCompliant).toBe(true);
  });

  it("attaches a guide URL to externally-verified items + LUT", () => {
    const s = buildComplianceSnapshot(baseSeller);
    expect(s.items.find((i) => i.key === "iec")?.guideUrl).toMatch(/dgft\.gov\.in/);
    expect(s.items.find((i) => i.key === "gst")?.guideUrl).toMatch(/gst\.gov\.in/);
    expect(s.items.find((i) => i.key === "lut")?.guideUrl).toMatch(/gst\.gov\.in/);
  });
});

describe("composeDisplayedErs", () => {
  const fullSeller = buildComplianceSnapshot({
    ...baseSeller,
    iecVerified: true,
    gstVerified: true,
    gstLutOnFile: true,
    adCode: "6390031-7700300",
    bankFemaReady: true,
  });

  const emptySeller = buildComplianceSnapshot(baseSeller);

  it("returns the raw product score for a fully compliant seller", () => {
    expect(composeDisplayedErs(85, fullSeller)).toBe(85);
    expect(composeDisplayedErs(100, fullSeller)).toBe(100);
  });

  it("scales down for a non-compliant seller", () => {
    expect(composeDisplayedErs(100, emptySeller)).toBe(80); // 100 × 0.8
    expect(composeDisplayedErs(50, emptySeller)).toBe(40); // 50 × 0.8
  });

  it("rounds to the nearest integer", () => {
    // 33 × 0.85 = 28.05 → 28
    const twoMet = buildComplianceSnapshot({
      ...baseSeller,
      iecVerified: true,
      gstVerified: true,
    });
    expect(composeDisplayedErs(33, twoMet)).toBe(28);
  });

  it("handles zero score cleanly", () => {
    expect(composeDisplayedErs(0, fullSeller)).toBe(0);
    expect(composeDisplayedErs(0, emptySeller)).toBe(0);
  });
});
