// @vitest-environment node
// Pure mock embedder — no DB / network.

import { describe, expect, it } from "vitest";
import { MockEmbeddingProvider, mockEmbed } from "@/lib/ai/embeddings/mock";
import { EMBEDDING_DIMS } from "@/lib/ai/embeddings/provider";
import { buildIndexableText } from "@/lib/ai/embeddings/text";

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

describe("mockEmbed", () => {
  it("returns a vector of the canonical 1536 dimensions", () => {
    const v = mockEmbed("anything");
    expect(v).toHaveLength(EMBEDDING_DIMS);
  });

  it("is deterministic — same text in, same vector out", () => {
    const a = mockEmbed("Banarasi silk shawl from Mubarakpur");
    const b = mockEmbed("Banarasi silk shawl from Mubarakpur");
    expect(a).toEqual(b);
  });

  it("L2-normalises the output (magnitude ≈ 1)", () => {
    const v = mockEmbed("Banarasi silk shawl, hand-woven near Varanasi");
    let mag = 0;
    for (const x of v) mag += x * x;
    expect(Math.sqrt(mag)).toBeCloseTo(1, 5);
  });

  it("returns the zero vector for empty / tokenless input", () => {
    const v = mockEmbed("");
    expect(v).toHaveLength(EMBEDDING_DIMS);
    expect(v.every((x) => x === 0)).toBe(true);
  });

  it("clusters texts that share tokens (cosine sim well above 0)", () => {
    const a = mockEmbed("Handwoven Banarasi silk shawl, Mubarakpur");
    const b = mockEmbed("Pure mulberry silk shawl from the Banarasi cluster");
    const c = mockEmbed("Cold-pressed mustard oil, single-origin, Rajasthan");
    expect(cosine(a, b)).toBeGreaterThan(0.3);
    expect(cosine(a, c)).toBeLessThan(cosine(a, b));
  });

  it("is case- and punctuation-insensitive", () => {
    const a = mockEmbed("Banarasi Silk Shawl");
    const b = mockEmbed("banarasi, silk! shawl?!");
    // Same tokens → identical vector.
    expect(a).toEqual(b);
  });
});

describe("MockEmbeddingProvider", () => {
  it("delegates embed() to mockEmbed and matches", async () => {
    const p = new MockEmbeddingProvider();
    const fromProvider = await p.embed("Handwoven Banarasi silk shawl");
    const fromFn = mockEmbed("Handwoven Banarasi silk shawl");
    expect(fromProvider).toEqual(fromFn);
  });

  it("embedBatch returns one vector per input in order", async () => {
    const p = new MockEmbeddingProvider();
    const v = await p.embedBatch(["silk", "spice", "brass"]);
    expect(v).toHaveLength(3);
    expect(v[0]).toEqual(mockEmbed("silk"));
    expect(v[1]).toEqual(mockEmbed("spice"));
    expect(v[2]).toEqual(mockEmbed("brass"));
  });
});

describe("buildIndexableText", () => {
  it("concatenates title + description + tags + category", () => {
    const out = buildIndexableText({
      titleEn: "Handwoven Banarasi silk shawl",
      descriptionEn: "Pure mulberry silk, hand-woven near Varanasi.",
      searchTags: ["banarasi silk", "handwoven shawl"],
      categoryName: "Handwoven Textiles",
    });
    expect(out).toContain("Handwoven Banarasi silk shawl");
    expect(out).toContain("mulberry silk");
    expect(out).toContain("banarasi silk");
    expect(out).toContain("Handwoven Textiles");
  });

  it("skips null / undefined / blank fields gracefully", () => {
    const out = buildIndexableText({
      titleEn: "Banarasi shawl",
      descriptionEn: null,
      searchTags: undefined,
      categoryName: "",
    });
    expect(out).toBe("Banarasi shawl");
  });

  it("collapses repeated whitespace", () => {
    const out = buildIndexableText({
      titleEn: "Banarasi   shawl",
      descriptionEn: "Soft\nhand,   quiet sheen.",
      searchTags: undefined,
      categoryName: null,
    });
    expect(out).not.toMatch(/\s{2,}/);
  });
});
