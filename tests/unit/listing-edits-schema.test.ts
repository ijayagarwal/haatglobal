// @vitest-environment node
// Pure schema tests for the review-step validator.

import { describe, expect, it } from "vitest";
import { saveListingEditsSchema } from "@/lib/seller/listing-schemas";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

const good = {
  productId: PRODUCT_ID,
  titleEn: "Handwoven Banarasi silk shawl, Mubarakpur cluster",
  descriptionEn:
    "Hand-woven on traditional jacquard looms in Uttar Pradesh. Pure mulberry silk with a quiet sheen. Drape it over a coat in autumn or fold it as a stole.",
  hsCode: "6214",
  weightG: 280,
  lengthCm: 220,
  widthCm: 80,
  heightCm: 1,
  basePriceInr: 24000,
};

describe("saveListingEditsSchema", () => {
  it("accepts a well-formed submission", () => {
    expect(saveListingEditsSchema.safeParse(good).success).toBe(true);
  });

  it("coerces numeric strings (form posts string values)", () => {
    const r = saveListingEditsSchema.safeParse({
      ...good,
      weightG: "280",
      lengthCm: "220",
      basePriceInr: "24000",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.weightG).toBe(280);
      expect(r.data.lengthCm).toBe(220);
      expect(r.data.basePriceInr).toBe(24000);
    }
  });

  it("rejects titles shorter than 10 chars", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, titleEn: "Short" }).success).toBe(false);
  });

  it("rejects titles longer than 120 chars", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, titleEn: "x".repeat(130) }).success).toBe(
      false,
    );
  });

  it("rejects descriptions shorter than 50 chars", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, descriptionEn: "Too short" }).success).toBe(
      false,
    );
  });

  it("rejects HS codes that aren't 4-8 digits", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, hsCode: "62" }).success).toBe(false);
    expect(saveListingEditsSchema.safeParse({ ...good, hsCode: "621012345" }).success).toBe(false);
    expect(saveListingEditsSchema.safeParse({ ...good, hsCode: "62A4" }).success).toBe(false);
  });

  it("rejects zero or negative prices", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, basePriceInr: 0 }).success).toBe(false);
    expect(saveListingEditsSchema.safeParse({ ...good, basePriceInr: -100 }).success).toBe(false);
  });

  it("rejects non-integer prices (no paise)", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, basePriceInr: 24000.5 }).success).toBe(
      false,
    );
  });

  it("rejects prices over the ceiling", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, basePriceInr: 50_000_000 }).success).toBe(
      false,
    );
  });

  it("rejects zero or negative dimensions", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, lengthCm: 0 }).success).toBe(false);
    expect(saveListingEditsSchema.safeParse({ ...good, widthCm: -1 }).success).toBe(false);
  });
});
