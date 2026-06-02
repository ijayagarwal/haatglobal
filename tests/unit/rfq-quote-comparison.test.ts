/**
 * Quote comparison filter + sort + best-match — Plan P5.C040.
 *
 * Pins the pure helpers the buyer's comparison page (P5.C036-039)
 * relies on. The card grid's "Best match" ribbon, the filter chips,
 * and the sort dropdown all funnel through these three functions —
 * mistakes here directly cost the buyer a good supplier.
 */

import { describe, expect, it } from "vitest";
import {
  bestMatchQuoteId,
  type ComparisonContext,
  certCoverage,
  filterQuotes,
  type QuoteForComparison,
  sortQuotes,
} from "@/lib/rfq/quote-comparison";

const quote = (overrides: Partial<QuoteForComparison> = {}): QuoteForComparison => ({
  quoteId: "q-1",
  status: "submitted",
  unitPriceUsdMinor: 200,
  moq: 500,
  leadTimeDays: 21,
  certificationsHeld: [],
  aiRankScore: 0.5,
  submittedAt: new Date("2026-06-01T00:00:00Z"),
  ...overrides,
});

const ctx = (overrides: Partial<ComparisonContext> = {}): ComparisonContext => ({
  requiredCertifications: [],
  targetUnitPriceUsdMinor: null,
  ...overrides,
});

describe("filterQuotes", () => {
  it("returns everything when no filters are set", () => {
    const quotes = [quote({ quoteId: "a" }), quote({ quoteId: "b" })];
    expect(filterQuotes(quotes, {}, ctx())).toEqual(quotes);
  });

  it("drops quotes missing required certifications", () => {
    const required = ["ISO 9001", "FSSAI"];
    const quotes = [
      quote({ quoteId: "covers-all", certificationsHeld: ["ISO 9001", "FSSAI"] }),
      quote({ quoteId: "partial", certificationsHeld: ["ISO 9001"] }),
      quote({ quoteId: "none", certificationsHeld: [] }),
    ];
    const out = filterQuotes(
      quotes,
      { meetsAllCerts: true },
      ctx({ requiredCertifications: required }),
    );
    expect(out.map((q) => q.quoteId)).toEqual(["covers-all"]);
  });

  it("treats meetsAllCerts as a pass-through when nothing was required", () => {
    const quotes = [
      quote({ quoteId: "a", certificationsHeld: [] }),
      quote({ quoteId: "b", certificationsHeld: ["ISO 9001"] }),
    ];
    const out = filterQuotes(quotes, { meetsAllCerts: true }, ctx());
    expect(out.map((q) => q.quoteId)).toEqual(["a", "b"]);
  });

  it("drops quotes above the target unit price", () => {
    const quotes = [
      quote({ quoteId: "cheap", unitPriceUsdMinor: 150 }),
      quote({ quoteId: "match", unitPriceUsdMinor: 200 }),
      quote({ quoteId: "over", unitPriceUsdMinor: 250 }),
    ];
    const out = filterQuotes(
      quotes,
      { withinTargetPrice: true },
      ctx({ targetUnitPriceUsdMinor: 200 }),
    );
    expect(out.map((q) => q.quoteId)).toEqual(["cheap", "match"]);
  });

  it("drops everything for withinTargetPrice when the RFQ has no target", () => {
    const quotes = [quote({ quoteId: "a" })];
    const out = filterQuotes(quotes, { withinTargetPrice: true }, ctx());
    expect(out).toEqual([]);
  });
});

describe("sortQuotes", () => {
  it("sorts by best-match using aiRankScore desc", () => {
    const quotes = [
      quote({ quoteId: "low", aiRankScore: 0.3 }),
      quote({ quoteId: "high", aiRankScore: 0.9 }),
      quote({ quoteId: "mid", aiRankScore: 0.6 }),
    ];
    const out = sortQuotes(quotes, "best-match");
    expect(out.map((q) => q.quoteId)).toEqual(["high", "mid", "low"]);
  });

  it("ties on aiRankScore break to earlier submittedAt", () => {
    const quotes = [
      quote({
        quoteId: "later",
        aiRankScore: 0.8,
        submittedAt: new Date("2026-06-02T00:00:00Z"),
      }),
      quote({
        quoteId: "earlier",
        aiRankScore: 0.8,
        submittedAt: new Date("2026-06-01T00:00:00Z"),
      }),
    ];
    const out = sortQuotes(quotes, "best-match");
    expect(out[0]?.quoteId).toBe("earlier");
  });

  it("sorts by lowest-price ascending", () => {
    const quotes = [
      quote({ quoteId: "expensive", unitPriceUsdMinor: 500 }),
      quote({ quoteId: "cheap", unitPriceUsdMinor: 100 }),
      quote({ quoteId: "mid", unitPriceUsdMinor: 250 }),
    ];
    const out = sortQuotes(quotes, "lowest-price");
    expect(out.map((q) => q.quoteId)).toEqual(["cheap", "mid", "expensive"]);
  });

  it("sorts by fastest-delivery ascending lead time", () => {
    const quotes = [
      quote({ quoteId: "slow", leadTimeDays: 60 }),
      quote({ quoteId: "fast", leadTimeDays: 7 }),
      quote({ quoteId: "mid", leadTimeDays: 21 }),
    ];
    const out = sortQuotes(quotes, "fastest-delivery");
    expect(out.map((q) => q.quoteId)).toEqual(["fast", "mid", "slow"]);
  });

  it("pushes null sort dimensions to the end", () => {
    const quotes = [
      quote({ quoteId: "unknown-price", unitPriceUsdMinor: null }),
      quote({ quoteId: "priced", unitPriceUsdMinor: 100 }),
    ];
    expect(sortQuotes(quotes, "lowest-price").map((q) => q.quoteId)).toEqual([
      "priced",
      "unknown-price",
    ]);
  });

  it("does not mutate input", () => {
    const quotes = [
      quote({ quoteId: "a", aiRankScore: 0.3 }),
      quote({ quoteId: "b", aiRankScore: 0.9 }),
    ];
    const original = quotes.map((q) => q.quoteId);
    sortQuotes(quotes, "best-match");
    expect(quotes.map((q) => q.quoteId)).toEqual(original);
  });
});

describe("bestMatchQuoteId", () => {
  it("picks the highest aiRankScore", () => {
    const quotes = [
      quote({ quoteId: "a", aiRankScore: 0.3 }),
      quote({ quoteId: "b", aiRankScore: 0.95 }),
      quote({ quoteId: "c", aiRankScore: 0.6 }),
    ];
    expect(bestMatchQuoteId(quotes)).toBe("b");
  });

  it("skips quotes with null or zero scores", () => {
    const quotes = [
      quote({ quoteId: "a", aiRankScore: null }),
      quote({ quoteId: "b", aiRankScore: 0 }),
      quote({ quoteId: "c", aiRankScore: 0.4 }),
    ];
    expect(bestMatchQuoteId(quotes)).toBe("c");
  });

  it("returns null when no quote has a positive score", () => {
    const quotes = [
      quote({ quoteId: "a", aiRankScore: 0 }),
      quote({ quoteId: "b", aiRankScore: null }),
    ];
    expect(bestMatchQuoteId(quotes)).toBeNull();
  });

  it("returns null on empty input", () => {
    expect(bestMatchQuoteId([])).toBeNull();
  });
});

describe("certCoverage", () => {
  it("counts intersecting certifications", () => {
    const out = certCoverage(
      quote({ certificationsHeld: ["ISO 9001", "FSSAI"] }),
      ctx({
        requiredCertifications: ["ISO 9001", "FSSAI", "APEDA"],
      }),
    );
    expect(out).toEqual({ held: 2, required: 3, coversAll: false });
  });

  it("marks coversAll only when the held set contains every required cert", () => {
    const out = certCoverage(
      quote({ certificationsHeld: ["A", "B", "C"] }),
      ctx({
        requiredCertifications: ["A", "B"],
      }),
    );
    expect(out).toEqual({ held: 2, required: 2, coversAll: true });
  });

  it("never reports coversAll when no certifications were required", () => {
    expect(
      certCoverage(quote({ certificationsHeld: ["A"] }), ctx({ requiredCertifications: [] })),
    ).toEqual({ held: 0, required: 0, coversAll: false });
  });
});
