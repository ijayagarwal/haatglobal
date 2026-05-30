// @vitest-environment node
// Pure function — no DB. Collision-probing path is integration-test
// territory; this file pins the deterministic slug-shaping rules.

import { describe, expect, it } from "vitest";
import { makeSlugCandidate } from "@/lib/seller/slug";

describe("makeSlugCandidate", () => {
  it("lowercases + hyphen-joins simple inputs", () => {
    expect(makeSlugCandidate("Priya Sharma")).toBe("priya-sharma");
    expect(makeSlugCandidate("Banaras Silk Weavers")).toBe("banaras-silk-weavers");
  });

  it("collapses repeats and trims edges", () => {
    expect(makeSlugCandidate("  Priya   Sharma   ")).toBe("priya-sharma");
    expect(makeSlugCandidate("--priya--sharma--")).toBe("priya-sharma");
  });

  it("expands '&' to ' and '", () => {
    expect(makeSlugCandidate("Ravi & Sons")).toBe("ravi-and-sons");
  });

  it("strips punctuation and non-ASCII via NFKD normalisation", () => {
    expect(makeSlugCandidate("Banáras' Silks!")).toBe("banaras-silks");
  });

  it("clips at the 60-char ceiling without leaving a trailing hyphen", () => {
    const long = "a".repeat(120);
    const out = makeSlugCandidate(long);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.endsWith("-")).toBe(false);
  });

  it("falls back to 'artisan' when the input squashes to under 2 chars", () => {
    expect(makeSlugCandidate("")).toBe("artisan");
    expect(makeSlugCandidate("   ")).toBe("artisan");
    expect(makeSlugCandidate("!!!")).toBe("artisan");
    expect(makeSlugCandidate("a")).toBe("artisan");
    expect(makeSlugCandidate(null)).toBe("artisan");
    expect(makeSlugCandidate(undefined)).toBe("artisan");
  });
});
