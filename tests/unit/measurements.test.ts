// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  formatDimensions,
  formatWeight,
  fromCm,
  isDimensionUnit,
  isWeightUnit,
  shippingGrams,
  toCm,
  toGrams,
} from "@/lib/listing/measurements";

describe("toGrams / shippingGrams", () => {
  it("uses the exact unit definitions", () => {
    expect(toGrams(1, "ct")).toBe(0.2);
    expect(toGrams(2.4, "kg")).toBe(2400);
    expect(toGrams(500, "mg")).toBe(0.5);
    expect(toGrams(1, "oz")).toBeCloseTo(28.349523125, 9);
    expect(toGrams(1, "lb")).toBeCloseTo(453.59237, 9);
  });

  it("rounds shipping weight up to whole grams, never below 1 g", () => {
    expect(shippingGrams(1.25, "ct")).toBe(1); // 0.25 g
    expect(shippingGrams(4.75, "g")).toBe(5);
    expect(shippingGrams(450, "g")).toBe(450);
    expect(shippingGrams(1, "oz")).toBe(29);
  });

  it("ignores float noise instead of adding a gram", () => {
    // 0.1 + 0.2 style artefacts must not push 3 g to 4 g.
    expect(shippingGrams(0.003, "kg")).toBe(3);
    expect(shippingGrams(15, "ct")).toBe(3);
  });

  it("returns 0 for nonsense so callers can reject it", () => {
    expect(shippingGrams(0, "g")).toBe(0);
    expect(shippingGrams(Number.NaN, "g")).toBe(0);
  });
});

describe("toCm / fromCm", () => {
  it("converts to centimetres with two decimals", () => {
    expect(toCm(6.5, "mm")).toBe(0.65);
    expect(toCm(3.25, "in")).toBe(8.26);
    expect(toCm(12.345, "cm")).toBe(12.35);
  });

  it("round-trips a value in the seller's unit", () => {
    expect(fromCm(toCm(6.5, "mm"), "mm")).toBe(6.5);
    expect(fromCm(toCm(3.25, "in"), "in")).toBe(3.25);
    expect(fromCm(toCm(42, "cm"), "cm")).toBe(42);
  });
});

describe("unit guards", () => {
  it("accept only the closed sets", () => {
    expect(isWeightUnit("ct")).toBe(true);
    expect(isWeightUnit("tola")).toBe(false);
    expect(isWeightUnit(null)).toBe(false);
    expect(isDimensionUnit("mm")).toBe(true);
    expect(isDimensionUnit("ft")).toBe(false);
  });
});

describe("buyer-facing formatting", () => {
  it("keeps carats with grams alongside", () => {
    expect(formatWeight(1.25, "ct")).toBe("1.25 ct (0.25 g)");
    expect(formatWeight(450, "g")).toBe("450 g");
    expect(formatWeight(2.4, "kg")).toBe("2.4 kg");
    expect(formatWeight(1, "lb")).toBe("1 lb (454 g)");
  });

  it("formats sizes in the seller's unit and skips missing sides", () => {
    expect(formatDimensions({ lengthCm: 0.65, widthCm: 0.5, heightCm: 0.32 }, "mm")).toBe(
      "6.5 × 5 × 3.2 mm",
    );
    expect(formatDimensions({ lengthCm: 180, widthCm: 45, heightCm: null }, "cm")).toBe(
      "180 × 45 cm",
    );
    expect(formatDimensions({ lengthCm: null, widthCm: null, heightCm: null }, "cm")).toBeNull();
  });
});
