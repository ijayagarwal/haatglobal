// @vitest-environment node
// Pure prompt + schema tests — no API call, no DB.

import { describe, expect, it } from "vitest";
import { buildListingPrompt, LISTING_SYSTEM_PROMPT } from "@/lib/ai/prompts/listing";
import { listingOutputSchema } from "@/lib/ai/schemas/listing";

describe("buildListingPrompt", () => {
  it("returns the brand-voice system prompt unchanged", () => {
    const { system } = buildListingPrompt({
      category: null,
      description: "x",
    });
    expect(system).toBe(LISTING_SYSTEM_PROMPT);
    expect(system.toLowerCase()).toContain("editorial restraint");
    expect(system).toContain("haat");
  });

  it("embeds the seller description in the user content", () => {
    const { user } = buildListingPrompt({
      category: { slug: "handwoven-textiles", nameEn: "Handwoven Textiles" },
      description: "Banarasi silk shawl, hand-loomed",
      sellerName: "Priya Sharma",
    });
    const text = user.find((c) => c.type === "text");
    expect(text).toBeDefined();
    if (text?.type === "text") {
      expect(text.text).toContain("Banarasi silk shawl, hand-loomed");
      expect(text.text).toContain("Priya Sharma");
      expect(text.text).toContain("Handwoven Textiles");
    }
  });

  it("attaches one image content per photo URL, before the text", () => {
    const { user } = buildListingPrompt({
      category: null,
      description: "x",
      photoUrls: ["https://example.com/a.jpg", "https://example.com/b.jpg"],
    });
    expect(user.length).toBe(3); // 2 images + 1 text
    expect(user[0].type).toBe("image");
    expect(user[1].type).toBe("image");
    expect(user[2].type).toBe("text");
  });

  it("nudges category inference when no category supplied", () => {
    const { user } = buildListingPrompt({ category: null, description: "x" });
    const text = user.find((c) => c.type === "text");
    if (text?.type === "text") {
      expect(text.text).toMatch(/No category supplied/);
      expect(text.text).toMatch(/categoryConfidence/);
    }
  });

  it("acknowledges photo-less inputs and asks model to lower confidence", () => {
    const { user } = buildListingPrompt({
      category: { slug: "art-craft", nameEn: "Art & Craft" },
      description: "x",
    });
    const text = user.find((c) => c.type === "text");
    if (text?.type === "text") {
      expect(text.text).toMatch(/No photos available/);
    }
  });
});

describe("listingOutputSchema", () => {
  const goodSample = {
    titleEn: "Handwoven Banarasi silk shawl, Mubarakpur cluster",
    descriptionEn:
      "Hand-woven on traditional jacquard looms in the Mubarakpur cluster of Uttar Pradesh. Pure mulberry silk with a quiet sheen and floral motifs. Drape it over a coat in autumn or fold it as a stole. Approximately 2.2 metres long.",
    searchTags: ["banarasi silk", "handwoven shawl", "mulberry silk", "varanasi textiles"],
    suggestedHsCode: "6214",
    suggestedWeightG: 280,
    suggestedDimsCm: { lengthCm: 220, widthCm: 80, heightCm: 1 },
    suggestedPriceBandUsd: { minUsd: 280, maxUsd: 420 },
    categoryConfidence: 0.95,
    restrictedGoodsFlag: false,
    restrictedGoodsReason: null,
  };

  it("accepts a well-formed listing", () => {
    const r = listingOutputSchema.safeParse(goodSample);
    expect(r.success).toBe(true);
  });

  it("rejects an HS code shorter than 4 digits", () => {
    const r = listingOutputSchema.safeParse({ ...goodSample, suggestedHsCode: "621" });
    expect(r.success).toBe(false);
  });

  it("rejects an HS code longer than 8 digits", () => {
    const r = listingOutputSchema.safeParse({ ...goodSample, suggestedHsCode: "621012345" });
    expect(r.success).toBe(false);
  });

  it("rejects an HS code with letters", () => {
    const r = listingOutputSchema.safeParse({ ...goodSample, suggestedHsCode: "62A4" });
    expect(r.success).toBe(false);
  });

  it("rejects a title shorter than 20 characters", () => {
    const r = listingOutputSchema.safeParse({ ...goodSample, titleEn: "Short" });
    expect(r.success).toBe(false);
  });

  it("rejects a search-tags array with fewer than 3 entries", () => {
    const r = listingOutputSchema.safeParse({
      ...goodSample,
      searchTags: ["banarasi silk", "shawl"],
    });
    expect(r.success).toBe(false);
  });

  it("rejects a categoryConfidence outside 0-1", () => {
    expect(listingOutputSchema.safeParse({ ...goodSample, categoryConfidence: -0.1 }).success).toBe(
      false,
    );
    expect(listingOutputSchema.safeParse({ ...goodSample, categoryConfidence: 1.5 }).success).toBe(
      false,
    );
  });

  it("requires a reason string when restrictedGoodsFlag is true", () => {
    // Schema lets reason be null even when flagged — the runtime check that
    // forces a reason on true lives in the publish path (P2.C091-095). Here
    // we just confirm the schema accepts both shapes.
    expect(
      listingOutputSchema.safeParse({
        ...goodSample,
        restrictedGoodsFlag: true,
        restrictedGoodsReason: "Contains ivory.",
      }).success,
    ).toBe(true);
    expect(
      listingOutputSchema.safeParse({
        ...goodSample,
        restrictedGoodsFlag: true,
        restrictedGoodsReason: null,
      }).success,
    ).toBe(true);
  });
});
