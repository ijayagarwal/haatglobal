import { describe, expect, it } from "vitest";
import {
  proposeSubcategorySchema,
  reviewProposalSchema,
  slugifyLabel,
  uniqueSlug,
} from "@/lib/categories/proposal-schemas";

describe("slugifyLabel", () => {
  it("lowercases and hyphenates", () => {
    expect(slugifyLabel("Kurtas")).toBe("kurtas");
    expect(slugifyLabel("Brass Lamps")).toBe("brass-lamps");
    expect(slugifyLabel("  Kids   Ethnic  ")).toBe("kids-ethnic");
  });

  it("folds diacritics instead of dropping the letter", () => {
    expect(slugifyLabel("Châle")).toBe("chale");
    expect(slugifyLabel("Jaipur Rajaí")).toBe("jaipur-rajai");
  });

  it("spells out an ampersand rather than losing the word", () => {
    expect(slugifyLabel("Bags & Purses")).toBe("bags-and-purses");
  });

  it("strips punctuation and never leaves leading/trailing hyphens", () => {
    expect(slugifyLabel("!!!Kurtas!!!")).toBe("kurtas");
    expect(slugifyLabel("Men's Wear")).toBe("men-s-wear");
    expect(slugifyLabel("---Shawls---")).toBe("shawls");
  });

  it("returns empty for input with nothing sluggable", () => {
    expect(slugifyLabel("!!!")).toBe("");
    expect(slugifyLabel("   ")).toBe("");
  });

  it("caps length without leaving a trailing hyphen", () => {
    const slug = slugifyLabel("a".repeat(40) + " " + "b".repeat(40));
    expect(slug.length).toBeLessThanOrEqual(64);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("uniqueSlug", () => {
  it("returns the base when it's free", () => {
    expect(uniqueSlug("kurtas", new Set())).toBe("kurtas");
  });

  it("suffixes on collision", () => {
    expect(uniqueSlug("kurtas", new Set(["kurtas"]))).toBe("kurtas-2");
    expect(uniqueSlug("kurtas", new Set(["kurtas", "kurtas-2"]))).toBe("kurtas-3");
  });

  it("skips over gaps rather than reusing a taken slug", () => {
    expect(uniqueSlug("kurtas", new Set(["kurtas", "kurtas-3"]))).toBe("kurtas-2");
  });
});

describe("proposeSubcategorySchema", () => {
  const base = { productId: crypto.randomUUID(), categorySlug: "apparel", label: "Kurtas" };

  it("accepts a well-formed proposal", () => {
    const parsed = proposeSubcategorySchema.safeParse(base);
    expect(parsed.success).toBe(true);
  });

  it("rejects a label that would slugify to nothing", () => {
    const parsed = proposeSubcategorySchema.safeParse({ ...base, label: "!!!!" });
    expect(parsed.success).toBe(false);
  });

  it("rejects a one-character label", () => {
    expect(proposeSubcategorySchema.safeParse({ ...base, label: "K" }).success).toBe(false);
  });

  it("normalises a blank note to undefined", () => {
    const parsed = proposeSubcategorySchema.safeParse({ ...base, note: "   " });
    expect(parsed.success && parsed.data.note).toBeUndefined();
  });
});

describe("reviewProposalSchema", () => {
  const id = crypto.randomUUID();

  it("approves without a note", () => {
    expect(reviewProposalSchema.safeParse({ proposalId: id, decision: "approve" }).success).toBe(
      true,
    );
  });

  it("refuses a rejection with no reason — the seller sees this", () => {
    const parsed = reviewProposalSchema.safeParse({ proposalId: id, decision: "reject" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((i) => i.path[0] === "reviewNote")).toBe(true);
    }
  });

  it("accepts a rejection with a reason", () => {
    const parsed = reviewProposalSchema.safeParse({
      proposalId: id,
      decision: "reject",
      reviewNote: "Already covered by Dupattas & stoles.",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an admin label that would slugify to nothing", () => {
    const parsed = reviewProposalSchema.safeParse({
      proposalId: id,
      decision: "approve",
      label: "???",
    });
    expect(parsed.success).toBe(false);
  });
});
