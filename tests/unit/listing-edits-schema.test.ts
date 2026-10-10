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
  weightValue: 280,
  weightUnit: "g",
  length: 220,
  width: 80,
  height: 1,
  dimensionUnit: "cm",
  basePriceInr: 24000,
};

describe("saveListingEditsSchema", () => {
  it("accepts a well-formed submission", () => {
    expect(saveListingEditsSchema.safeParse(good).success).toBe(true);
  });

  it("coerces numeric strings (form posts string values)", () => {
    const r = saveListingEditsSchema.safeParse({
      ...good,
      weightValue: "280",
      length: "220",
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
    expect(saveListingEditsSchema.safeParse({ ...good, length: 0 }).success).toBe(false);
    expect(saveListingEditsSchema.safeParse({ ...good, width: -1 }).success).toBe(false);
  });

  it("takes a sub-gram gemstone in carats and keeps the decimals", () => {
    const r = saveListingEditsSchema.safeParse({
      ...good,
      weightValue: "1.25",
      weightUnit: "ct",
      length: "6.5",
      width: "5",
      height: "3.2",
      dimensionUnit: "mm",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.weightValue).toBe(1.25);
      expect(r.data.weightUnit).toBe("ct");
      // 1.25 ct = 0.25 g — ships as the 1 g minimum.
      expect(r.data.weightG).toBe(1);
      expect(r.data.lengthCm).toBe(0.65);
      expect(r.data.heightCm).toBe(0.32);
    }
  });

  it("rounds shipping weight up, never down", () => {
    const r = saveListingEditsSchema.safeParse({ ...good, weightValue: "4.75" });
    expect(r.success && r.data.weightG).toBe(5);
    const kg = saveListingEditsSchema.safeParse({ ...good, weightValue: "2.4", weightUnit: "kg" });
    expect(kg.success && kg.data.weightG).toBe(2400);
  });

  it("defaults the units to grams and centimetres", () => {
    const { weightUnit: _w, dimensionUnit: _d, ...noUnits } = good;
    const r = saveListingEditsSchema.safeParse(noUnits);
    expect(r.success && [r.data.weightUnit, r.data.dimensionUnit]).toEqual(["g", "cm"]);
  });

  it("rejects an unknown unit, an over-weight parcel and an over-size side", () => {
    expect(saveListingEditsSchema.safeParse({ ...good, weightUnit: "tola" }).success).toBe(false);
    const heavy = saveListingEditsSchema.safeParse({ ...good, weightValue: 71, weightUnit: "kg" });
    expect(heavy.success).toBe(false);
    if (!heavy.success) expect(heavy.error.issues[0]?.path).toEqual(["weightValue"]);
    const long = saveListingEditsSchema.safeParse({ ...good, length: 11, dimensionUnit: "in" });
    expect(long.success).toBe(true); // 27.94 cm is fine
    const huge = saveListingEditsSchema.safeParse({ ...good, length: 400, dimensionUnit: "in" });
    expect(huge.success).toBe(false);
  });
});
