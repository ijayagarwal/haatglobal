// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pincodeSchema, sellerBusinessSchema } from "@/lib/seller/schemas";

const VALID = {
  businessName: "Ganges Handicrafts",
  businessType: "proprietorship" as const,
  city: "Jaipur",
  state: "Rajasthan",
  pincode: "302001",
  categoryPrimary: "handwoven-textiles",
  languagesSpoken: ["en", "hi"],
};

describe("pincodeSchema", () => {
  it("accepts a valid 6-digit pincode", () => {
    expect(pincodeSchema.safeParse("302001").success).toBe(true);
  });

  it("rejects a pincode that starts with 0", () => {
    const r = pincodeSchema.safeParse("002001");
    expect(r.success).toBe(false);
  });

  it("rejects a pincode of the wrong length", () => {
    expect(pincodeSchema.safeParse("30200").success).toBe(false);
    expect(pincodeSchema.safeParse("3020012").success).toBe(false);
  });

  it("rejects pincode with letters", () => {
    expect(pincodeSchema.safeParse("30200A").success).toBe(false);
  });
});

describe("sellerBusinessSchema", () => {
  it("accepts a complete valid payload", () => {
    const r = sellerBusinessSchema.safeParse(VALID);
    expect(r.success).toBe(true);
  });

  it("rejects an empty primary category with the custom message", () => {
    const r = sellerBusinessSchema.safeParse({ ...VALID, categoryPrimary: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const issue = r.error.issues.find((i) => i.path[0] === "categoryPrimary");
      expect(issue?.message).toMatch(/Choose your primary category/);
    }
  });

  it("rejects an empty languages array", () => {
    const r = sellerBusinessSchema.safeParse({ ...VALID, languagesSpoken: [] });
    expect(r.success).toBe(false);
    if (!r.success) {
      const issue = r.error.issues.find((i) => i.path[0] === "languagesSpoken");
      expect(issue?.message).toMatch(/at least one language/);
    }
  });

  it("trims whitespace from text fields", () => {
    const r = sellerBusinessSchema.safeParse({ ...VALID, city: "  Jaipur  " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.city).toBe("Jaipur");
  });

  it("rejects an unknown business type", () => {
    const r = sellerBusinessSchema.safeParse({ ...VALID, businessType: "cooperative" });
    expect(r.success).toBe(false);
  });
});
