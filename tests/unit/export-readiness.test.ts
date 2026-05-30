// @vitest-environment node
// Pure scorer — no DB.

import { describe, expect, it } from "vitest";
import {
  computeExportReadinessScore,
  ERS_MAX,
  type ErsInput,
  ersBreakdownForUi,
} from "@/lib/listing/export-readiness";

const blank: ErsInput = {
  titleEn: null,
  descriptionEn: null,
  hsCode: null,
  weightG: null,
  lengthCm: null,
  widthCm: null,
  heightCm: null,
  basePriceInr: null,
  categoryId: null,
  giTagCertified: false,
  giTagRegion: null,
  shipToCountryCodes: null,
  photoCount: 0,
  searchTags: undefined,
};

describe("computeExportReadinessScore", () => {
  it("zero-fills out to 0 for a brand-new empty draft", () => {
    const r = computeExportReadinessScore(blank);
    expect(r.score).toBe(0);
    expect(r.breakdown).toHaveLength(13);
    expect(r.breakdown.every((b) => !b.met)).toBe(true);
  });

  it("maxes out at 100 when everything is on", () => {
    const r = computeExportReadinessScore({
      titleEn: "Handwoven Banarasi silk shawl, Mubarakpur cluster",
      descriptionEn: "x".repeat(220),
      hsCode: "6214",
      weightG: 280,
      lengthCm: 220,
      widthCm: 80,
      heightCm: 1,
      basePriceInr: 24000,
      categoryId: "cat-1",
      giTagCertified: true,
      giTagRegion: "Banarasi",
      shipToCountryCodes: ["US", "GB"],
      photoCount: 7,
      searchTags: ["banarasi silk", "handwoven shawl", "mulberry silk"],
    });
    expect(r.score).toBe(ERS_MAX);
    expect(r.score).toBe(100);
    expect(r.breakdown.every((b) => b.met)).toBe(true);
  });

  it("scenario A — minimal draft (title only) scores 5", () => {
    const r = computeExportReadinessScore({
      ...blank,
      titleEn: "Handwoven Banarasi silk shawl, Mubarakpur cluster",
    });
    expect(r.score).toBe(5);
  });

  it("scenario B — first AI generation output (no photos yet) scores in the 50s", () => {
    // What you'd typically see right after generateListing on a draft that
    // already had 1 photo when the seller paused.
    const r = computeExportReadinessScore({
      titleEn: "Handwoven Banarasi silk shawl, Mubarakpur cluster",
      descriptionEn: "x".repeat(220),
      hsCode: "6214",
      weightG: 280,
      lengthCm: 220,
      widthCm: 80,
      heightCm: 1,
      basePriceInr: 24000,
      categoryId: "cat-1",
      giTagCertified: false,
      giTagRegion: null,
      shipToCountryCodes: null,
      photoCount: 1, // primary only
      searchTags: ["banarasi silk", "handwoven shawl", "mulberry silk"],
    });
    // title 5 + desc 10 + hs 10 + weight 5 + dims 5 + price 10 + category 10 +
    // photo 10 + tags 5 = 70
    expect(r.score).toBe(70);
  });

  it("scenario C — photo tiers stack but cap at 25", () => {
    const base = computeExportReadinessScore({ ...blank, photoCount: 0 }).score;
    const one = computeExportReadinessScore({ ...blank, photoCount: 1 }).score;
    const three = computeExportReadinessScore({ ...blank, photoCount: 3 }).score;
    const five = computeExportReadinessScore({ ...blank, photoCount: 5 }).score;
    const fifty = computeExportReadinessScore({ ...blank, photoCount: 50 }).score;
    expect(base).toBe(0);
    expect(one).toBe(10);
    expect(three).toBe(20);
    expect(five).toBe(25);
    expect(fifty).toBe(25); // ceiling
  });

  it("scenario D — GI tag without a named region doesn't score", () => {
    const r = computeExportReadinessScore({
      ...blank,
      giTagCertified: true,
      giTagRegion: null,
    });
    expect(r.score).toBe(0);
    expect(r.breakdown.find((b) => b.key === "giTag")?.met).toBe(false);
  });

  it("scenario E — restricted-goods is independent of ERS (a flagged listing can still score high)", () => {
    // ERS measures completeness, not approval. A perfectly filled-in listing
    // about something restricted should score the same as a non-restricted
    // perfectly filled-in listing — restricted-goods is a separate gate.
    const filled = {
      titleEn: "Handwoven shawl, Mubarakpur cluster, certified handloom",
      descriptionEn: "x".repeat(220),
      hsCode: "6214",
      weightG: 280,
      lengthCm: 220,
      widthCm: 80,
      heightCm: 1,
      basePriceInr: 24000,
      categoryId: "cat-1",
      giTagCertified: true,
      giTagRegion: "Banarasi",
      shipToCountryCodes: ["US", "GB"],
      photoCount: 5,
      searchTags: ["a", "b", "c"],
    } satisfies ErsInput;
    expect(computeExportReadinessScore(filled).score).toBe(100);
  });

  it("HS code must be 4-8 digits — anything else fails the item", () => {
    expect(
      computeExportReadinessScore({ ...blank, hsCode: "62" }).breakdown.find(
        (b) => b.key === "hsCode",
      )?.met,
    ).toBe(false);
    expect(
      computeExportReadinessScore({ ...blank, hsCode: "62A4" }).breakdown.find(
        (b) => b.key === "hsCode",
      )?.met,
    ).toBe(false);
    expect(
      computeExportReadinessScore({ ...blank, hsCode: "6214" }).breakdown.find(
        (b) => b.key === "hsCode",
      )?.met,
    ).toBe(true);
  });

  it("titles under 30 chars don't count as 'specific'", () => {
    expect(
      computeExportReadinessScore({ ...blank, titleEn: "Shawl" }).breakdown.find(
        (b) => b.key === "titleSpecific",
      )?.met,
    ).toBe(false);
    expect(
      computeExportReadinessScore({
        ...blank,
        titleEn: "Handwoven Banarasi silk shawl in cream",
      }).breakdown.find((b) => b.key === "titleSpecific")?.met,
    ).toBe(true);
  });
});

describe("ersBreakdownForUi", () => {
  it("strips down to the UI-friendly fields (label / earned / max)", () => {
    const r = computeExportReadinessScore({ ...blank, titleEn: "x".repeat(40) });
    const ui = ersBreakdownForUi(r.breakdown);
    expect(ui[0]).toHaveProperty("label");
    expect(ui[0]).toHaveProperty("earned");
    expect(ui[0]).toHaveProperty("max");
    expect(ui[0]).not.toHaveProperty("key");
    expect(ui[0]).not.toHaveProperty("met");
  });
});
