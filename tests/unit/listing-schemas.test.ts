// @vitest-environment node
// Pure schema tests — no DB / network / SDK.

import { describe, expect, it } from "vitest";
import {
  buildCategorySuggestionPrompt,
  CATEGORY_SUGGESTION_SYSTEM_PROMPT,
} from "@/lib/ai/prompts/category-suggestion";
import { buildCategorySuggestionSchema } from "@/lib/ai/schemas/category-suggestion";
import { saveCategorySchema, saveDescriptionSchema } from "@/lib/seller/listing-schemas";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

describe("saveDescriptionSchema", () => {
  it("accepts a typical seller description", () => {
    const r = saveDescriptionSchema.safeParse({
      productId: PRODUCT_ID,
      description: "Banarasi silk shawl, hand-woven near Varanasi.",
    });
    expect(r.success).toBe(true);
  });

  it("rejects descriptions shorter than 12 chars", () => {
    const r = saveDescriptionSchema.safeParse({
      productId: PRODUCT_ID,
      description: "Short",
    });
    expect(r.success).toBe(false);
  });

  it("rejects descriptions over 2000 chars", () => {
    const r = saveDescriptionSchema.safeParse({
      productId: PRODUCT_ID,
      description: "x".repeat(2100),
    });
    expect(r.success).toBe(false);
  });

  it("trims whitespace before validating", () => {
    const r = saveDescriptionSchema.safeParse({
      productId: PRODUCT_ID,
      description: "   Banarasi silk shawl, hand-woven.   ",
    });
    expect(r.success).toBe(true);
  });
});

describe("saveCategorySchema", () => {
  it("accepts a slug + productId", () => {
    expect(
      saveCategorySchema.safeParse({
        productId: PRODUCT_ID,
        categorySlug: "handwoven-textiles",
      }).success,
    ).toBe(true);
  });

  it("rejects empty slug", () => {
    expect(
      saveCategorySchema.safeParse({
        productId: PRODUCT_ID,
        categorySlug: "",
      }).success,
    ).toBe(false);
  });
});

describe("buildCategorySuggestionSchema", () => {
  it("enforces the slug enum from the seeded set", () => {
    const schema = buildCategorySuggestionSchema([
      "handwoven-textiles",
      "heritage-home",
      "spice-flavour",
    ]);
    expect(
      schema.safeParse({
        categorySlug: "handwoven-textiles",
        confidence: 0.91,
        reason: "Looks like a hand-loomed shawl.",
      }).success,
    ).toBe(true);

    // Hallucinated slug → reject.
    expect(
      schema.safeParse({
        categorySlug: "made-up-slug",
        confidence: 0.5,
        reason: "Whatever.",
      }).success,
    ).toBe(false);
  });

  it("rejects confidence outside 0..1", () => {
    const schema = buildCategorySuggestionSchema(["handwoven-textiles"]);
    expect(
      schema.safeParse({
        categorySlug: "handwoven-textiles",
        confidence: 1.5,
        reason: "Looks right.",
      }).success,
    ).toBe(false);
  });
});

describe("buildCategorySuggestionPrompt", () => {
  it("renders the system prompt unchanged", () => {
    const { system } = buildCategorySuggestionPrompt({
      description: "x",
      categories: [{ slug: "handwoven-textiles", nameEn: "Handwoven Textiles" }],
    });
    expect(system).toBe(CATEGORY_SUGGESTION_SYSTEM_PROMPT);
    expect(system).toContain("haat");
  });

  it("embeds the slug list and the seller description", () => {
    const { user } = buildCategorySuggestionPrompt({
      description: "Banarasi silk shawl, hand-woven.",
      categories: [
        { slug: "handwoven-textiles", nameEn: "Handwoven Textiles" },
        { slug: "heritage-home", nameEn: "Heritage Home" },
      ],
    });
    const text = user.find((c) => c.type === "text");
    if (text?.type === "text") {
      expect(text.text).toContain("handwoven-textiles");
      expect(text.text).toContain("heritage-home");
      expect(text.text).toContain("Banarasi silk shawl, hand-woven.");
    }
  });

  it("prepends image blocks for every photo URL", () => {
    const { user } = buildCategorySuggestionPrompt({
      description: "x",
      categories: [{ slug: "handwoven-textiles", nameEn: "Handwoven Textiles" }],
      photoUrls: ["https://example.com/a.jpg", "https://example.com/b.jpg"],
    });
    expect(user.filter((c) => c.type === "image")).toHaveLength(2);
    expect(user[user.length - 1].type).toBe("text");
  });
});
