// @vitest-environment node
// Pure functions — no DB.

import { describe, expect, it } from "vitest";
import type { Seller } from "@/lib/db/schema";
import { getDashboardMetrics, metricSubtitles } from "@/lib/seller/metrics";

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

describe("getDashboardMetrics", () => {
  it("returns honest zeros for a brand-new seller", () => {
    const m = getDashboardMetrics(blank);
    expect(m.totalOrders).toBe(0);
    expect(m.ordersThisWeek).toBe(0);
    expect(m.gmvThisMonthInr).toBe(0);
    expect(m.pendingPayoutInr).toBe(0);
    expect(m.avgRating).toBeNull();
  });

  it("returns honest zeros for a null seller (defensive)", () => {
    const m = getDashboardMetrics(null);
    expect(m.totalOrders).toBe(0);
    expect(m.avgRating).toBeNull();
  });

  it("reads totalOrders + avgRating from the seller row", () => {
    const m = getDashboardMetrics({ ...blank, totalOrders: 7, avgRating: 4.7 });
    expect(m.totalOrders).toBe(7);
    expect(m.avgRating).toBeCloseTo(4.7);
  });

  it("windowed metrics are 0 even with lifetime orders (await P3+)", () => {
    // Until orders / shipments / escrow_holds tables land, the windowed +
    // payout figures must stay at 0. This test prevents accidental
    // proxy-reads from the rollup that would mis-state "this week".
    const m = getDashboardMetrics({ ...blank, totalOrders: 25, totalGmvInr: 5_00_000 });
    expect(m.ordersThisWeek).toBe(0);
    expect(m.gmvThisMonthInr).toBe(0);
    expect(m.pendingPayoutInr).toBe(0);
  });
});

describe("metricSubtitles", () => {
  it("explains zeros with brand voice", () => {
    const subs = metricSubtitles(getDashboardMetrics(blank));
    expect(subs.ordersThisWeek).toMatch(/No orders/);
    expect(subs.gmvThisMonth).toMatch(/Nothing shipped/);
    expect(subs.pendingPayout).toMatch(/Nothing in escrow/);
    expect(subs.avgRating).toMatch(/No reviews/);
  });

  it("drops the orders/GMV subtitles once lifetime orders > 0", () => {
    const subs = metricSubtitles(getDashboardMetrics({ ...blank, totalOrders: 3 }));
    // The seller has SOME history — the zero windowed values are now their
    // own story, not "you've never done anything".
    expect(subs.ordersThisWeek).toBeNull();
    expect(subs.gmvThisMonth).toBeNull();
  });

  it("drops the rating subtitle once a rating exists", () => {
    const subs = metricSubtitles(getDashboardMetrics({ ...blank, avgRating: 4.2 }));
    expect(subs.avgRating).toBeNull();
  });
});
