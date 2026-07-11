/**
 * Lexical search relevance — the primary ranking signal while the
 * embedding provider is a semantically meaningless mock.
 */

import { describe, expect, it } from "vitest";
import { lexicalScore, rankByLexicalScore, tokenizeQuery } from "@/lib/buyer/search-lexical";

const fields = (title: string, description?: string) => ({ title, description });

describe("tokenizeQuery", () => {
  it("lowercases, splits, and drops 1-char noise", () => {
    expect(tokenizeQuery("Silk Saree!")).toEqual(["silk", "saree"]);
    expect(tokenizeQuery("a b saree")).toEqual(["saree"]);
    expect(tokenizeQuery("")).toEqual([]);
  });
});

describe("lexicalScore", () => {
  it("weights title hits double", () => {
    const tokens = tokenizeQuery("saree");
    expect(lexicalScore(fields("Teal silk saree"), tokens)).toBe(2);
    expect(lexicalScore(fields("Pendant lamp", "goes well with a saree"), tokens)).toBe(1);
    expect(lexicalScore(fields("Pendant lamp"), tokens)).toBe(0);
  });

  it("forgives plurals both ways via stemming the token", () => {
    expect(lexicalScore(fields("Silk saree with zari"), tokenizeQuery("sarees"))).toBe(2);
  });
});

describe("rankByLexicalScore", () => {
  const rows = [
    { id: "lamp", title: "Hand-etched iron pendant lamp" },
    { id: "saree", title: "Teal blue Dola silk saree" },
    { id: "kurta", title: "Embroidered cotton kurta", description: "pairs with a saree" },
  ];
  const fieldsOf = (r: (typeof rows)[number]) => ({ title: r.title, description: r.description });

  it("puts title matches first, then description matches, then the rest", () => {
    const ranked = rankByLexicalScore(rows, "saree", fieldsOf);
    expect(ranked.map((r) => r.id)).toEqual(["saree", "kurta", "lamp"]);
  });

  it("keeps the original (embedding) order when nothing matches", () => {
    const ranked = rankByLexicalScore(rows, "pottery", fieldsOf);
    expect(ranked.map((r) => r.id)).toEqual(["lamp", "saree", "kurta"]);
  });

  it("is stable within equal scores", () => {
    const ranked = rankByLexicalScore(rows, "silk cotton", fieldsOf);
    expect(ranked.map((r) => r.id)).toEqual(["saree", "kurta", "lamp"]);
  });
});
