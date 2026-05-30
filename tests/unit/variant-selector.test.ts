import { describe, expect, it } from "vitest";
import { resolveVariant, type VariantOption } from "@/components/buyer/product/VariantSelector";

/**
 * Pure-resolver tests for the variant selector. The chip rendering itself
 * is exercised manually + visually in the storefront; the *correctness*
 * of which variant a (axis × value) selection maps to is the part that
 * needs deterministic coverage.
 */

const VARIANTS: VariantOption[] = [
  {
    id: "v-maroon-m",
    label: "Maroon · M",
    attributes: { Colour: "Maroon", Size: "M" },
    priceDeltaInr: null,
    stock: 3,
    available: true,
  },
  {
    id: "v-maroon-l",
    label: "Maroon · L",
    attributes: { Colour: "Maroon", Size: "L" },
    priceDeltaInr: null,
    stock: 0,
    available: true,
  },
  {
    id: "v-indigo-m",
    label: "Indigo · M",
    attributes: { Colour: "Indigo", Size: "M" },
    priceDeltaInr: 50_000,
    stock: 5,
    available: true,
  },
  {
    id: "v-indigo-l",
    label: "Indigo · L",
    attributes: { Colour: "Indigo", Size: "L" },
    priceDeltaInr: 50_000,
    stock: 2,
    available: false,
  },
];

describe("resolveVariant", () => {
  it("returns null when no axes are selected", () => {
    expect(resolveVariant(VARIANTS, {})).toBeNull();
  });

  it("returns null when only one of two required axes is selected", () => {
    expect(resolveVariant(VARIANTS, { Colour: "Maroon" })).toBeNull();
  });

  it("returns the exact match when every axis is selected", () => {
    expect(resolveVariant(VARIANTS, { Colour: "Indigo", Size: "M" })?.id).toBe("v-indigo-m");
  });

  it("returns null when the selection has no matching SKU", () => {
    expect(resolveVariant(VARIANTS, { Colour: "Pistachio", Size: "M" })).toBeNull();
  });

  it("returns sold-out variants too — caller decides what to do with them", () => {
    // v-maroon-l has stock: 0; resolver doesn't filter, it just matches.
    expect(resolveVariant(VARIANTS, { Colour: "Maroon", Size: "L" })?.id).toBe("v-maroon-l");
  });
});
