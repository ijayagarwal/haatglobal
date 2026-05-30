// @vitest-environment node
// Pure scanners — no DB.

import { describe, expect, it } from "vitest";
import { scanCounterfeit } from "@/lib/listing/counterfeit-scan";
import { scanRestrictedGoods } from "@/lib/listing/restricted-goods";

describe("scanRestrictedGoods", () => {
  it("passes a normal listing through cleanly", () => {
    const r = scanRestrictedGoods({
      titleEn: "Handwoven Banarasi silk shawl, Mubarakpur cluster",
      descriptionEn:
        "Pure mulberry silk warp and weft, woven on traditional jacquard looms over twelve weeks.",
    });
    expect(r.flagged).toBe(false);
    expect(r.hits).toHaveLength(0);
  });

  it("catches ivory anywhere in the text", () => {
    const r = scanRestrictedGoods({
      titleEn: "Hand-carved ivory pendant on silver chain",
      descriptionEn: "Sourced from a private collection.",
    });
    expect(r.flagged).toBe(true);
    expect(r.hits[0].category).toBe("ivory");
    expect(r.reasons[0]).toMatch(/keyword/i);
  });

  it("catches wildlife products (tortoise shell, peacock feather)", () => {
    const r = scanRestrictedGoods({
      titleEn: "Tortoise-shell hair comb",
      descriptionEn: "",
    });
    expect(r.flagged).toBe(true);
    expect(r.hits.some((h) => h.category === "wildlife")).toBe(true);
  });

  it("catches narcotics references in either field", () => {
    const r = scanRestrictedGoods({
      titleEn: "Brass diya set",
      descriptionEn: "Pairs beautifully with a hashish-scented incense stick.",
    });
    expect(r.flagged).toBe(true);
    expect(r.hits.some((h) => h.category === "narcotics")).toBe(true);
  });

  it("returns multiple hits across categories", () => {
    const r = scanRestrictedGoods({
      titleEn: "Antique ivory carving",
      descriptionEn: "Pre-colonial origin.",
    });
    expect(r.flagged).toBe(true);
    // Both "antiques" and "ivory" — two distinct category hits.
    const cats = r.hits.map((h) => h.category);
    expect(cats).toContain("antiques");
    expect(cats).toContain("ivory");
  });

  it("is case-insensitive", () => {
    const r = scanRestrictedGoods({ titleEn: "IVORY pendant", descriptionEn: null });
    expect(r.flagged).toBe(true);
  });

  it("uses word boundaries — 'knifing' doesn't fire 'knife'", () => {
    const r = scanRestrictedGoods({
      titleEn: "Brass diya set",
      descriptionEn: "The craft style cuts cleanly with knifing-edge precision.",
    });
    expect(r.flagged).toBe(false);
  });

  it("returns a clean result on empty / null input", () => {
    expect(scanRestrictedGoods({ titleEn: null, descriptionEn: null })).toEqual({
      flagged: false,
      hits: [],
      reasons: [],
    });
    expect(scanRestrictedGoods({ titleEn: "", descriptionEn: "" }).flagged).toBe(false);
  });

  it("returns at most one hit per category, not per matched keyword", () => {
    const r = scanRestrictedGoods({
      titleEn: "Ivory pendant with mammoth ivory inlay",
      descriptionEn: "",
    });
    expect(r.hits.filter((h) => h.category === "ivory")).toHaveLength(1);
  });
});

describe("scanCounterfeit", () => {
  it("passes a normal listing through cleanly", () => {
    const r = scanCounterfeit({
      titleEn: "Handwoven Banarasi silk shawl, Mubarakpur cluster",
      descriptionEn: "Pure mulberry silk, hand-woven over twelve weeks.",
    });
    expect(r.flagged).toBe(false);
  });

  it("catches a luxury brand mention in the title", () => {
    const r = scanCounterfeit({
      titleEn: "Louis Vuitton-style monogram clutch",
      descriptionEn: "Inspired by the iconic French house.",
    });
    expect(r.flagged).toBe(true);
    expect(r.hits[0].brand).toBe("Louis Vuitton");
  });

  it("catches aliases (Bvlgari → Bulgari)", () => {
    const r = scanCounterfeit({
      titleEn: "Bvlgari-inspired jewellery box",
      descriptionEn: "",
    });
    expect(r.flagged).toBe(true);
    expect(r.hits[0].brand).toBe("Bulgari");
  });

  it("catches Hermès via Birkin alias", () => {
    const r = scanCounterfeit({
      titleEn: "Birkin-style leather tote",
      descriptionEn: "",
    });
    expect(r.flagged).toBe(true);
    expect(r.hits[0].brand).toBe("Hermès");
  });

  it("is case-insensitive", () => {
    const r = scanCounterfeit({ titleEn: "GUCCI inspired", descriptionEn: null });
    expect(r.flagged).toBe(true);
  });

  it("uses word boundaries — 'fender' doesn't fire 'Fendi'", () => {
    const r = scanCounterfeit({
      titleEn: "Hand-carved wooden fender for a bull cart",
      descriptionEn: "Traditional Rajasthani craft.",
    });
    expect(r.flagged).toBe(false);
  });

  it("catches multiple brands and dedupes by canonical name", () => {
    const r = scanCounterfeit({
      titleEn: "Rolex- and Cartier-inspired wristbands",
      descriptionEn: "",
    });
    const brands = r.hits.map((h) => h.brand);
    expect(brands).toContain("Rolex");
    expect(brands).toContain("Cartier");
    expect(brands).toHaveLength(2);
  });

  it("returns a clean result on empty input", () => {
    expect(scanCounterfeit({ titleEn: null, descriptionEn: null })).toEqual({
      flagged: false,
      hits: [],
      reasons: [],
    });
  });
});
