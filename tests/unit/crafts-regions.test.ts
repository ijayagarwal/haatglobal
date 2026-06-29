import { describe, expect, it } from "vitest";
import { MIN_REGION_PRODUCTS, regionIntro, slugifyRegion } from "@/lib/crafts/regions";

describe("slugifyRegion", () => {
  it("lowercases and hyphenates spaces", () => {
    expect(slugifyRegion("Tamil Nadu")).toBe("tamil-nadu");
    expect(slugifyRegion("  Rajasthan  ")).toBe("rajasthan");
  });

  it("expands & to 'and'", () => {
    expect(slugifyRegion("Jammu & Kashmir")).toBe("jammu-and-kashmir");
  });

  it("strips punctuation and collapses separators", () => {
    expect(slugifyRegion("Delhi (NCR)")).toBe("delhi-ncr");
  });
});

describe("regionIntro", () => {
  it("returns a curated intro for a known region", () => {
    const intro = regionIntro("rajasthan", "Rajasthan");
    expect(intro.heading).toMatch(/Rajasthan/);
    expect(intro.blurb.length).toBeGreaterThan(20);
  });

  it("falls back gracefully for an unknown region", () => {
    const intro = regionIntro("nagaland", "Nagaland");
    expect(intro.heading).toBe("Handicrafts from Nagaland");
    expect(intro.blurb).toMatch(/Nagaland/);
  });
});

describe("MIN_REGION_PRODUCTS", () => {
  it("is a small positive integer", () => {
    expect(Number.isInteger(MIN_REGION_PRODUCTS)).toBe(true);
    expect(MIN_REGION_PRODUCTS).toBeGreaterThan(0);
  });
});
