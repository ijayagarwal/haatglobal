import { describe, expect, it } from "vitest";
import { isLiveCategory, LIVE_CATEGORY_SLUGS, onlyLiveCategories } from "@/lib/categories/live";

describe("live categories", () => {
  it("is exactly the live launch set", () => {
    expect([...LIVE_CATEGORY_SLUGS].sort()).toEqual(
      ["apparel", "art-craft", "handwoven-textiles", "jewellery", "leather-bags"].sort(),
    );
  });

  it("isLiveCategory recognises live slugs and rejects others / null", () => {
    expect(isLiveCategory("apparel")).toBe(true);
    expect(isLiveCategory("handwoven-textiles")).toBe(true);
    expect(isLiveCategory("art-craft")).toBe(true);
    expect(isLiveCategory("spice-flavour")).toBe(false);
    expect(isLiveCategory(null)).toBe(false);
    expect(isLiveCategory(undefined)).toBe(false);
  });

  it("onlyLiveCategories keeps live rows in order, drops the rest", () => {
    const rows = [{ slug: "apparel" }, { slug: "spice-flavour" }, { slug: "jewellery" }];
    expect(onlyLiveCategories(rows).map((r) => r.slug)).toEqual(["apparel", "jewellery"]);
  });
});
