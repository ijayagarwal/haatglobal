import { describe, expect, it } from "vitest";
import { buildCategoryHref, parseCategoryQuery } from "@/lib/buyer/category-query";

describe("parseCategoryQuery", () => {
  it("returns defaults for an empty querystring", () => {
    const q = parseCategoryQuery({});
    expect(q).toEqual({
      giOnly: false,
      priceMin: null,
      priceMax: null,
      priceCurrency: "INR",
      tiers: [],
      shipTo: null,
      sub: null,
      orderMode: null,
      moqMax: null,
      availability: null,
      origin: null,
      sort: "recent",
      page: 1,
    });
  });

  it("parses gi=1 as the boolean toggle", () => {
    expect(parseCategoryQuery({ gi: "1" }).giOnly).toBe(true);
    expect(parseCategoryQuery({ gi: "0" }).giOnly).toBe(false);
    expect(parseCategoryQuery({ gi: "yes" }).giOnly).toBe(false);
  });

  it("parses the price band in rupees", () => {
    const q = parseCategoryQuery({ pmin: "500", pmax: "12000" });
    expect(q.priceMin).toBe(500);
    expect(q.priceMax).toBe(12_000);
  });

  it("drops negative or unparseable prices to null", () => {
    expect(parseCategoryQuery({ pmin: "-1" }).priceMin).toBeNull();
    expect(parseCategoryQuery({ pmin: "abc" }).priceMin).toBeNull();
    expect(parseCategoryQuery({ pmin: "" }).priceMin).toBeNull();
  });

  it("clamps absurd price ceilings to ₹10 cr", () => {
    expect(parseCategoryQuery({ pmax: "999999999999" }).priceMax).toBe(100_000_000);
  });

  it("filters tier values against the allow-list", () => {
    expect(parseCategoryQuery({ tier: "verified,trade" }).tiers).toEqual(["verified", "trade"]);
    expect(parseCategoryQuery({ tier: "verified,bogus,new" }).tiers).toEqual(["verified", "new"]);
    expect(parseCategoryQuery({ tier: "" }).tiers).toEqual([]);
  });

  it("filters shipTo against the allow-list", () => {
    expect(parseCategoryQuery({ shipTo: "US" }).shipTo).toBe("US");
    expect(parseCategoryQuery({ shipTo: "ZW" }).shipTo).toBeNull();
  });

  it("parses the order-mode filter against its allow-list", () => {
    expect(parseCategoryQuery({ order: "bulk" }).orderMode).toBe("bulk");
    expect(parseCategoryQuery({ order: "simple" }).orderMode).toBe("simple");
    expect(parseCategoryQuery({ order: "wholesale" }).orderMode).toBe("wholesale");
    expect(parseCategoryQuery({ order: "nonsense" }).orderMode).toBeNull();
    expect(parseCategoryQuery({}).orderMode).toBeNull();
  });

  it("falls back to 'recent' for unknown sort", () => {
    expect(parseCategoryQuery({ sort: "trending" }).sort).toBe("recent");
    expect(parseCategoryQuery({ sort: "popular" }).sort).toBe("popular");
    expect(parseCategoryQuery({ sort: "price-asc" }).sort).toBe("price-asc");
    expect(parseCategoryQuery({ sort: "ers" }).sort).toBe("ers");
  });

  it("clamps page to [1, 1000]", () => {
    expect(parseCategoryQuery({ page: "0" }).page).toBe(1);
    expect(parseCategoryQuery({ page: "-2" }).page).toBe(1);
    expect(parseCategoryQuery({ page: "abc" }).page).toBe(1);
    expect(parseCategoryQuery({ page: "9999" }).page).toBe(1000);
    expect(parseCategoryQuery({ page: "3" }).page).toBe(3);
  });

  it("takes only the first value when an array sneaks through (sort)", () => {
    expect(parseCategoryQuery({ sort: ["price-asc", "ers"] }).sort).toBe("price-asc");
  });

  it("accepts tier as repeated keys (the multi-checkbox form shape)", () => {
    expect(parseCategoryQuery({ tier: ["verified", "new"] }).tiers.sort()).toEqual([
      "new",
      "verified",
    ]);
  });

  it("dedupes a tier value that arrives in both array and comma form", () => {
    expect(parseCategoryQuery({ tier: ["verified", "verified,trade"] }).tiers.sort()).toEqual([
      "trade",
      "verified",
    ]);
  });
});

describe("buildCategoryHref", () => {
  it("emits a bare path when nothing is filtered", () => {
    expect(buildCategoryHref("handwoven-textiles", {})).toBe("/c/handwoven-textiles");
  });

  it("includes gi=1 only when true", () => {
    expect(buildCategoryHref("handwoven-textiles", { giOnly: true })).toBe(
      "/c/handwoven-textiles?gi=1",
    );
    expect(buildCategoryHref("handwoven-textiles", { giOnly: false })).toBe(
      "/c/handwoven-textiles",
    );
  });

  it("serialises tier as a comma list and sort only when non-default", () => {
    expect(
      buildCategoryHref("handwoven-textiles", {
        tiers: ["verified", "trade"],
        sort: "ers",
        page: 3,
      }),
    ).toBe("/c/handwoven-textiles?tier=verified%2Ctrade&sort=ers&page=3");
  });

  it("round-trips through parse → build → parse cleanly", () => {
    const start = {
      giOnly: true,
      priceMin: 500,
      priceMax: 8000,
      priceCurrency: "INR" as const,
      tiers: ["verified" as const],
      shipTo: "US" as const,
      sub: "sarees",
      orderMode: "bulk" as const,
      moqMax: 50,
      availability: "made-to-order" as const,
      origin: "gujarat",
      sort: "price-asc" as const,
      page: 2,
    };
    const href = buildCategoryHref("handwoven-textiles", start);
    const search = href.split("?")[1] ?? "";
    const raw = Object.fromEntries(new URLSearchParams(search).entries());
    expect(parseCategoryQuery(raw)).toEqual(start);
  });

  it("drops a malformed sub slug", () => {
    expect(parseCategoryQuery({ sub: "Not A Slug!" }).sub).toBeNull();
    expect(parseCategoryQuery({ sub: "mens-fashion" }).sub).toBe("mens-fashion");
  });
});
