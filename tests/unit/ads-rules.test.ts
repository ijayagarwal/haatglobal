// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  campaignCost,
  canTransition,
  isOpenCampaign,
  makeCampaignCode,
  sellerCanApprove,
  sellerCanCancel,
  trackedProductUrl,
} from "@/lib/ads/rules";
import { adRequestSchema } from "@/lib/ads/schemas";

describe("campaignCost", () => {
  it("prorates the monthly budget and adds the team fee", () => {
    const c = campaignCost({
      monthlyBudgetInrMinor: 10_000_00,
      durationDays: 30,
      managementFeeBps: 1000,
      coInvestBps: 0,
    });
    expect(c).toEqual({
      adSpendInrMinor: 10_000_00,
      feeInrMinor: 1_000_00,
      sellerPaysInrMinor: 11_000_00,
      haatAddsInrMinor: 0,
      totalMediaInrMinor: 10_000_00,
    });
  });

  it("prorates short campaigns and counts haat's co-investment separately", () => {
    const c = campaignCost({
      monthlyBudgetInrMinor: 10_000_00,
      durationDays: 14,
      managementFeeBps: 0,
      coInvestBps: 2000,
    });
    expect(c.adSpendInrMinor).toBe(4_66_667); // ₹4,666.67
    expect(c.sellerPaysInrMinor).toBe(c.adSpendInrMinor); // no fee
    expect(c.haatAddsInrMinor).toBe(93_333);
    expect(c.totalMediaInrMinor).toBe(c.adSpendInrMinor + c.haatAddsInrMinor);
  });

  it("never goes negative on junk", () => {
    const c = campaignCost({
      monthlyBudgetInrMinor: -5,
      durationDays: -3,
      managementFeeBps: -100,
      coInvestBps: -1,
    });
    expect(c.sellerPaysInrMinor).toBe(0);
    expect(c.haatAddsInrMinor).toBe(0);
  });
});

describe("campaign lifecycle", () => {
  it("moves forward through planning, approval and launch", () => {
    expect(canTransition("requested", "in_review")).toBe(true);
    expect(canTransition("in_review", "proposed")).toBe(true);
    expect(canTransition("proposed", "approved")).toBe(true);
    expect(canTransition("approved", "live")).toBe(true);
    expect(canTransition("live", "completed")).toBe(true);
  });

  it("lets the seller send a plan back, but never revives a closed campaign", () => {
    expect(canTransition("proposed", "in_review")).toBe(true);
    expect(canTransition("completed", "live")).toBe(false);
    expect(canTransition("declined", "in_review")).toBe(false);
    expect(canTransition("cancelled", "requested")).toBe(false);
    expect(canTransition("live", "cancelled")).toBe(false);
  });

  it("a seller may withdraw before launch, unless the budget is already paid", () => {
    expect(sellerCanCancel("requested", false)).toBe(true);
    expect(sellerCanCancel("approved", false)).toBe(true);
    expect(sellerCanCancel("approved", true)).toBe(false);
    expect(sellerCanCancel("live", false)).toBe(false);
    expect(sellerCanApprove("proposed")).toBe(true);
    expect(sellerCanApprove("requested")).toBe(false);
    expect(isOpenCampaign("live")).toBe(false);
    expect(isOpenCampaign("in_review")).toBe(true);
  });
});

describe("codes and tracked links", () => {
  it("makes readable codes without ambiguous characters", () => {
    const code = makeCampaignCode((n) => new Uint8Array(n).map((_, i) => i * 37));
    expect(code).toMatch(/^ADS-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
    expect(makeCampaignCode()).toMatch(/^ADS-[A-Z2-9]{6}$/);
  });

  it("tags product links with source, medium and campaign", () => {
    expect(
      trackedProductUrl("https://haatglobal.com/", "blue-pottery-vase", "ADS-7K3F9Q", "meta"),
    ).toBe(
      "https://haatglobal.com/products/blue-pottery-vase?utm_source=meta&utm_medium=paid&utm_campaign=ads-7k3f9q",
    );
    expect(trackedProductUrl("https://haatglobal.com", "x", "ADS-AAAAAA", "haat")).toContain(
      "utm_medium=feature",
    );
  });
});

describe("adRequestSchema", () => {
  const good = {
    goal: "festive",
    productIds: ["11111111-1111-4111-8111-111111111111"],
    markets: ["US", "GB"],
    channels: ["meta"],
    monthlyBudgetRupees: "10000",
    durationDays: "30",
    contactMethod: "whatsapp",
    contactPhone: "+91 98765 43210",
  };

  it("accepts a complete request", () => {
    const r = adRequestSchema.safeParse(good);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.monthlyBudgetRupees).toBe(10000);
  });

  it("needs a phone number for WhatsApp or a call, not for email", () => {
    expect(adRequestSchema.safeParse({ ...good, contactPhone: "" }).success).toBe(false);
    expect(
      adRequestSchema.safeParse({ ...good, contactMethod: "email", contactPhone: "" }).success,
    ).toBe(true);
  });

  it("rejects empty picks, odd durations and unknown channels", () => {
    expect(adRequestSchema.safeParse({ ...good, productIds: [] }).success).toBe(false);
    expect(adRequestSchema.safeParse({ ...good, markets: [] }).success).toBe(false);
    expect(adRequestSchema.safeParse({ ...good, durationDays: "45" }).success).toBe(false);
    expect(adRequestSchema.safeParse({ ...good, channels: ["tiktok"] }).success).toBe(false);
  });
});
