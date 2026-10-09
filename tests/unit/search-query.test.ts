import { describe, expect, it } from "vitest";
import { buildSearchHref, parseSearchQuery, QUERY_MAX_CHARS } from "@/lib/buyer/search-query";

describe("parseSearchQuery", () => {
  it("returns defaults for an empty querystring (sort=recent, no q)", () => {
    expect(parseSearchQuery({})).toEqual({
      q: "",
      giOnly: false,
      priceMin: null,
      priceMax: null,
      priceCurrency: "INR",
      tiers: [],
      shipTo: null,
      orderMode: null,
      moqMax: null,
      availability: null,
      origin: null,
      sort: "recent",
      page: 1,
    });
  });

  it("defaults sort to 'relevance' when q is set", () => {
    expect(parseSearchQuery({ q: "banarasi" }).sort).toBe("relevance");
  });

  it("trims and caps q at QUERY_MAX_CHARS", () => {
    const long = "x".repeat(QUERY_MAX_CHARS + 50);
    expect(parseSearchQuery({ q: `   ${long}   ` }).q.length).toBe(QUERY_MAX_CHARS);
  });

  it("respects an explicit sort even when q is set", () => {
    expect(parseSearchQuery({ q: "shawl", sort: "price-asc" }).sort).toBe("price-asc");
  });

  it("falls back to default sort when sort is unknown", () => {
    expect(parseSearchQuery({ q: "shawl", sort: "trending" }).sort).toBe("relevance");
    expect(parseSearchQuery({ sort: "trending" }).sort).toBe("recent");
    expect(parseSearchQuery({ sort: "popular" }).sort).toBe("popular");
  });

  it("parses tier as comma-list", () => {
    expect(parseSearchQuery({ tier: "verified,trade" }).tiers).toEqual(["verified", "trade"]);
  });

  it("parses tier as repeated keys (multi-checkbox form)", () => {
    expect(parseSearchQuery({ tier: ["verified", "new"] }).tiers.sort()).toEqual([
      "new",
      "verified",
    ]);
  });

  it("clamps price band like the category parser", () => {
    expect(parseSearchQuery({ pmin: "500", pmax: "abc" }).priceMax).toBeNull();
    expect(parseSearchQuery({ pmax: "999999999999" }).priceMax).toBe(100_000_000);
  });

  it("parses the order-mode filter against its allow-list", () => {
    expect(parseSearchQuery({ order: "bulk" }).orderMode).toBe("bulk");
    expect(parseSearchQuery({ order: "simple" }).orderMode).toBe("simple");
    expect(parseSearchQuery({ order: "nonsense" }).orderMode).toBeNull();
    expect(parseSearchQuery({}).orderMode).toBeNull();
  });
});

describe("buildSearchHref", () => {
  it("emits a bare path when nothing is filtered or queried", () => {
    expect(buildSearchHref({})).toBe("/search");
  });

  it("omits sort when it matches the q-conditional default", () => {
    // With q set, default sort is relevance — should be omitted.
    expect(buildSearchHref({ q: "shawl" })).toBe("/search?q=shawl");
    // Without q, default sort is recent — should be omitted.
    expect(buildSearchHref({ sort: "recent" })).toBe("/search");
  });

  it("emits sort when it differs from the conditional default", () => {
    expect(buildSearchHref({ q: "shawl", sort: "ers" })).toBe("/search?q=shawl&sort=ers");
  });

  it("round-trips through parse → build → parse", () => {
    const start = {
      q: "banarasi silk",
      giOnly: true,
      priceMin: 5000,
      priceMax: 30000,
      priceCurrency: "USD" as const,
      tiers: ["verified" as const],
      shipTo: "US" as const,
      orderMode: "simple" as const,
      moqMax: null,
      availability: "ready" as const,
      origin: "uttar-pradesh",
      sort: "ers" as const,
      page: 2,
    };
    const href = buildSearchHref(start);
    const search = href.split("?")[1] ?? "";
    const raw = Object.fromEntries(new URLSearchParams(search).entries());
    expect(parseSearchQuery(raw)).toEqual(start);
  });
});
