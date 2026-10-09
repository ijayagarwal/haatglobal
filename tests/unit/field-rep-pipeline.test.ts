/**
 * Field-rep pipeline classification — Plan P6.C014.
 *
 * Pin the four-stage funnel + the next-step descriptor so the rep
 * dashboard's counts and "what to do next" pill stay stable as the
 * sellers schema evolves.
 */

import { describe, expect, it } from "vitest";
import type { Seller } from "@/lib/db/schema";
import {
  classifyStage,
  nextStep,
  type PipelineSeller,
  stageHistogram,
  stageLabel,
  stageTone,
} from "@/lib/field-rep/pipeline";

const baseSeller: Seller = {
  id: "s-1",
  userId: "u-1",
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
  city: null,
  state: null,
  pincode: null,
  categoryPrimary: null,
  categorySecondary: null,
  languagesSpoken: null,
  shipsInternationally: null,
  socialLinks: null,
  otherPlatforms: null,
  onboardingMethod: "field_rep",
  onboardedByUserId: "rep-1",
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

function aug(overrides: Partial<PipelineSeller> = {}): PipelineSeller {
  return {
    ...baseSeller,
    publishedProductCount: 0,
    orderCount: 0,
    ...overrides,
  };
}

describe("classifyStage", () => {
  it("returns signup for a brand-new seller", () => {
    expect(classifyStage(aug())).toBe("signup");
  });

  it("orders short-circuit to activated regardless of completion stamp", () => {
    expect(classifyStage(aug({ orderCount: 1 }))).toBe("activated");
  });

  it("published products short-circuit to first_order regardless of completion stamp", () => {
    expect(classifyStage(aug({ publishedProductCount: 1 }))).toBe("first_order");
  });

  it("returns first_listing when signup is complete but no products published", () => {
    expect(classifyStage(aug({ onboardingCompletedAt: new Date() }))).toBe("first_listing");
  });

  it("returns first_order when products are live but no orders yet", () => {
    expect(
      classifyStage(aug({ onboardingCompletedAt: new Date(), publishedProductCount: 2 })),
    ).toBe("first_order");
  });

  it("returns activated once at least one order has arrived", () => {
    expect(
      classifyStage(
        aug({ onboardingCompletedAt: new Date(), publishedProductCount: 3, orderCount: 1 }),
      ),
    ).toBe("activated");
  });
});

describe("stageHistogram", () => {
  it("returns all four stages even when some are empty", () => {
    const hist = stageHistogram([aug(), aug()]);
    expect(hist.map((h) => h.stage)).toEqual([
      "signup",
      "first_listing",
      "first_order",
      "activated",
    ]);
  });

  it("counts each stage correctly", () => {
    const rows = [
      aug(), // signup
      aug(), // signup
      aug({ onboardingCompletedAt: new Date() }), // first_listing
      aug({ onboardingCompletedAt: new Date(), publishedProductCount: 1 }), // first_order
      aug({ onboardingCompletedAt: new Date(), publishedProductCount: 1, orderCount: 1 }), // activated
    ];
    const hist = stageHistogram(rows);
    expect(hist.find((h) => h.stage === "signup")?.count).toBe(2);
    expect(hist.find((h) => h.stage === "first_listing")?.count).toBe(1);
    expect(hist.find((h) => h.stage === "first_order")?.count).toBe(1);
    expect(hist.find((h) => h.stage === "activated")?.count).toBe(1);
  });
});

describe("nextStep", () => {
  it("points at business basics when no business name is set", () => {
    const n = nextStep(aug());
    expect(n.label).toBe("Business basics");
    expect(n.href).toBe("/field-rep/onboard/s-1/business");
  });

  it("points at identity once business basics land", () => {
    const n = nextStep(aug({ businessName: "Acme", pincode: "110001" }));
    expect(n.label).toBe("Identity verification");
    expect(n.href).toBe("/field-rep/onboard/s-1/identity");
  });

  it("points at bank once identity is verified", () => {
    const n = nextStep(aug({ businessName: "Acme", pincode: "110001", aadhaarVerified: true }));
    expect(n.label).toBe("Bank account");
    expect(n.href).toBe("/field-rep/onboard/s-1/bank");
  });

  it("nudges to finish signup once everything is verified but completion stamp missing", () => {
    const n = nextStep(
      aug({
        businessName: "Acme",
        pincode: "110001",
        aadhaarVerified: true,
        bankAccountId: "bank-1",
      }),
    );
    expect(n.label).toBe("Finish signup");
  });

  it("points at first listing after signup completion", () => {
    const n = nextStep(
      aug({
        businessName: "Acme",
        pincode: "110001",
        aadhaarVerified: true,
        bankAccountId: "bank-1",
        onboardingCompletedAt: new Date(),
      }),
    );
    expect(n.label).toBe("First listing");
    expect(n.href).toBe("/field-rep/onboard/s-1/listings");
  });

  it("tracks progress toward the 3-listing target", () => {
    const n = nextStep(
      aug({
        businessName: "Acme",
        pincode: "110001",
        aadhaarVerified: true,
        bankAccountId: "bank-1",
        onboardingCompletedAt: new Date(),
        publishedProductCount: 2,
      }),
    );
    expect(n.label).toBe("Next listing (2/3)");
    expect(n.href).toBe("/field-rep/onboard/s-1/listings");
  });

  it("returns null href once at three listings and waiting for an order", () => {
    const n = nextStep(
      aug({
        businessName: "Acme",
        pincode: "110001",
        aadhaarVerified: true,
        bankAccountId: "bank-1",
        onboardingCompletedAt: new Date(),
        publishedProductCount: 3,
      }),
    );
    expect(n.label).toBe("Awaiting first order");
    expect(n.href).toBeNull();
  });

  it("returns activated label after first order", () => {
    const n = nextStep(
      aug({
        businessName: "Acme",
        pincode: "110001",
        aadhaarVerified: true,
        bankAccountId: "bank-1",
        onboardingCompletedAt: new Date(),
        publishedProductCount: 3,
        orderCount: 1,
      }),
    );
    expect(n.label).toBe("Activated");
    expect(n.href).toBeNull();
  });
});

describe("labels and tones", () => {
  it("returns canonical labels", () => {
    expect(stageLabel("signup")).toBe("Signup");
    expect(stageLabel("first_listing")).toBe("Awaiting first listing");
    expect(stageLabel("first_order")).toBe("Awaiting first order");
    expect(stageLabel("activated")).toBe("Activated");
  });

  it("maps stages to badge tones", () => {
    expect(stageTone("signup")).toBe("neutral");
    expect(stageTone("first_listing")).toBe("amber");
    expect(stageTone("first_order")).toBe("amber");
    expect(stageTone("activated")).toBe("sage");
  });
});
