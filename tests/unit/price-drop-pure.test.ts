/**
 * Price-drop detector + INR formatter — Plan P5.C070.
 *
 * Pins the rule that drives every wishlister email. False
 * positives spam the cohort; false negatives lose a moment that
 * matters to buyers who saved the product.
 */

import { describe, expect, it } from "vitest";
import { detectsPriceDrop, formatInrPaiseToInr } from "@/lib/wishlist/price-drop-pure";

describe("detectsPriceDrop", () => {
  it("detects a clean drop (4800 → 3900)", () => {
    expect(detectsPriceDrop(4800_00, 3900_00)).toBe(true);
  });

  it("rejects an unchanged price", () => {
    expect(detectsPriceDrop(4800_00, 4800_00)).toBe(false);
  });

  it("rejects a price increase", () => {
    expect(detectsPriceDrop(3900_00, 4800_00)).toBe(false);
  });

  it("rejects a first publish (old is null)", () => {
    expect(detectsPriceDrop(null, 3900_00)).toBe(false);
  });

  it("rejects null new price (data missing)", () => {
    expect(detectsPriceDrop(4800_00, null)).toBe(false);
  });

  it("rejects when both are null", () => {
    expect(detectsPriceDrop(null, null)).toBe(false);
  });

  it("rejects undefined inputs (defensive against optional fields)", () => {
    expect(detectsPriceDrop(undefined, 1)).toBe(false);
    expect(detectsPriceDrop(1, undefined)).toBe(false);
  });

  it("rejects zero or negative prices (data shape we never expect)", () => {
    expect(detectsPriceDrop(0, 100)).toBe(false);
    expect(detectsPriceDrop(100, 0)).toBe(false);
    expect(detectsPriceDrop(100, -10)).toBe(false);
  });

  it("rejects non-finite values", () => {
    expect(detectsPriceDrop(Number.NaN, 100)).toBe(false);
    expect(detectsPriceDrop(100, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("formatInrPaiseToInr", () => {
  it("renders a small INR value with Indian grouping (₹4,800)", () => {
    expect(formatInrPaiseToInr(4800_00)).toMatch(/4,800/);
  });

  it("renders a large INR value with Indian lakh grouping (₹1,23,456)", () => {
    expect(formatInrPaiseToInr(1_23_456_00)).toMatch(/1,23,456/);
  });

  it("rounds to whole rupees (no paise shown)", () => {
    expect(formatInrPaiseToInr(4800_75)).toMatch(/4,801/);
  });

  it("never shows decimals in the output", () => {
    expect(formatInrPaiseToInr(4800_50)).not.toMatch(/\./);
  });
});
