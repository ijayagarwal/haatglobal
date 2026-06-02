/**
 * Masked B2B profile shaping — Plan P5.C020.
 *
 * Pins what the seller sees pre-quote-accept (handle, country,
 * sourcing answers, verification flags) vs post-accept (name,
 * registration, email, website added on top).
 *
 * Handle stability matters: two RFQs from the same buyer must
 * land the same handle so the seller can recognise a returning
 * prospect without our giving away the identity.
 */

import { describe, expect, it } from "vitest";
import { maskB2BProfile, revealB2BProfile, stableHandle } from "@/lib/b2b/masked-profile";
import type { B2BProfile } from "@/lib/db/schema";

const baseProfile = {
  id: "11111111-2222-3333-4444-555555555555",
  country: "US",
  businessEmailVerifiedAt: new Date("2026-06-01T00:00:00Z"),
  onboardingCompletedAt: new Date("2026-06-01T00:01:00Z"),
  sourcingInterests: {
    categories: ["handwoven-textiles", "heritage-home"],
    typicalQuantityBand: "medium" as const,
    targetMarkets: ["US", "CA"],
  },
};

describe("stableHandle", () => {
  it("returns a B- prefixed base36 slug", () => {
    expect(stableHandle("anything")).toMatch(/^B-[0-9A-Z]{4,8}$/);
  });

  it("is stable across calls with the same input", () => {
    expect(stableHandle("x::y")).toBe(stableHandle("x::y"));
  });

  it("differs for different inputs (collision rate is acceptable)", () => {
    expect(stableHandle("a::US")).not.toBe(stableHandle("a::GB"));
    expect(stableHandle("a::US")).not.toBe(stableHandle("b::US"));
  });
});

describe("maskB2BProfile", () => {
  it("never exposes business name / registration / website / email", () => {
    const masked = maskB2BProfile(baseProfile);
    const keys = Object.keys(masked);
    expect(keys).not.toContain("businessName");
    expect(keys).not.toContain("registrationNumber");
    expect(keys).not.toContain("website");
    expect(keys).not.toContain("businessEmail");
  });

  it("surfaces country + sourcing + verification flags", () => {
    const masked = maskB2BProfile(baseProfile);
    expect(masked.country).toBe("US");
    expect(masked.verified).toBe(true);
    expect(masked.onboardingComplete).toBe(true);
    expect(masked.sourcing.categories).toEqual(["handwoven-textiles", "heritage-home"]);
    expect(masked.sourcing.targetMarkets).toEqual(["US", "CA"]);
    expect(masked.sourcing.typicalQuantityBand).toBe("medium");
  });

  it("handle is a function of (id, country) — two RFQs same handle", () => {
    expect(maskB2BProfile(baseProfile).handle).toBe(maskB2BProfile({ ...baseProfile }).handle);
  });

  it("verified=false when email unverified", () => {
    expect(maskB2BProfile({ ...baseProfile, businessEmailVerifiedAt: null }).verified).toBe(false);
  });

  it("onboardingComplete=false when wizard not finished", () => {
    expect(maskB2BProfile({ ...baseProfile, onboardingCompletedAt: null }).onboardingComplete).toBe(
      false,
    );
  });

  it("empty sourcing when interests are null", () => {
    const masked = maskB2BProfile({ ...baseProfile, sourcingInterests: null });
    expect(masked.sourcing.categories).toEqual([]);
    expect(masked.sourcing.targetMarkets).toEqual([]);
    expect(masked.sourcing.typicalQuantityBand).toBeNull();
  });
});

describe("revealB2BProfile", () => {
  const full: B2BProfile = {
    ...baseProfile,
    userId: "user-1",
    businessName: "Brooklyn Studio Sourcing",
    registrationNumber: "EIN-12-3456789",
    website: "https://brooklynstudio.example",
    businessEmail: "procure@brooklynstudio.example",
    suspended: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  } as B2BProfile;

  it("includes everything the masked view exposes", () => {
    const revealed = revealB2BProfile(full);
    expect(revealed.handle).toBeDefined();
    expect(revealed.country).toBe("US");
    expect(revealed.sourcing.categories).toEqual(["handwoven-textiles", "heritage-home"]);
  });

  it("layers the previously-masked fields on top", () => {
    const revealed = revealB2BProfile(full);
    expect(revealed.businessName).toBe("Brooklyn Studio Sourcing");
    expect(revealed.registrationNumber).toBe("EIN-12-3456789");
    expect(revealed.website).toBe("https://brooklynstudio.example");
    expect(revealed.businessEmail).toBe("procure@brooklynstudio.example");
  });

  it("handle matches the masked view's handle for the same profile", () => {
    const masked = maskB2BProfile(baseProfile);
    const revealed = revealB2BProfile(full);
    expect(revealed.handle).toBe(masked.handle);
  });
});
