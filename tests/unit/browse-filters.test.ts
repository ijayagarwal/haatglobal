// @vitest-environment node
import { describe, expect, it } from "vitest";
import { priceBoundsInrMinor } from "@/lib/buyer/browse-price";
import {
  countActiveFilters,
  EMPTY_FILTERS,
  parseBrowseFilters,
  priceBands,
  withoutFilter,
  writeBrowseParams,
} from "@/lib/buyer/browse-query";
import { buildCategoryHref, parseCategoryQuery } from "@/lib/buyer/category-query";
import { buildSearchHref, parseSearchQuery } from "@/lib/buyer/search-query";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { indianStateBySlug, normalizeIndianState, stateSpellings } from "@/lib/geo/india-states";

describe("parseBrowseFilters — how the buyer is buying", () => {
  it("knows single pieces, bulk quotes and wholesale-only", () => {
    expect(parseBrowseFilters({ order: "simple" }).orderMode).toBe("simple");
    expect(parseBrowseFilters({ order: "bulk" }).orderMode).toBe("bulk");
    expect(parseBrowseFilters({ order: "wholesale" }).orderMode).toBe("wholesale");
  });

  it("a minimum-order cap implies bulk; with single pieces it is ignored", () => {
    expect(parseBrowseFilters({ moq: "50" })).toMatchObject({ orderMode: "bulk", moqMax: 50 });
    expect(parseBrowseFilters({ order: "wholesale", moq: "100" }).moqMax).toBe(100);
    expect(parseBrowseFilters({ order: "simple", moq: "50" })).toMatchObject({
      orderMode: "simple",
      moqMax: null,
    });
    expect(parseBrowseFilters({ order: "bulk", moq: "37" }).moqMax).toBeNull();
  });
});

describe("parseBrowseFilters — availability, origin, price", () => {
  it("allow-lists availability", () => {
    expect(parseBrowseFilters({ avail: "ready" }).availability).toBe("ready");
    expect(parseBrowseFilters({ avail: "made-to-order" }).availability).toBe("made-to-order");
    expect(parseBrowseFilters({ avail: "soon" }).availability).toBeNull();
  });

  it("accepts a known state slug only", () => {
    expect(parseBrowseFilters({ from: "rajasthan" }).origin).toBe("rajasthan");
    expect(parseBrowseFilters({ from: "Tamil-Nadu" }).origin).toBe("tamil-nadu");
    expect(parseBrowseFilters({ from: "atlantis" }).origin).toBeNull();
  });

  it("defaults the price currency to rupees (links from before pcur)", () => {
    expect(parseBrowseFilters({ pmin: "1000" })).toMatchObject({
      priceMin: 1000,
      priceCurrency: "INR",
    });
    expect(parseBrowseFilters({ pmax: "50", pcur: "usd" }).priceCurrency).toBe("USD");
    expect(parseBrowseFilters({ pmax: "50", pcur: "XYZ" }).priceCurrency).toBe("INR");
  });

  it("swaps a reversed price band instead of matching nothing", () => {
    expect(parseBrowseFilters({ pmin: "500", pmax: "100" })).toMatchObject({
      priceMin: 100,
      priceMax: 500,
    });
  });
});

describe("writeBrowseParams / hrefs", () => {
  it("round-trips every filter through the category href", () => {
    const q = parseCategoryQuery({
      order: "wholesale",
      moq: "100",
      avail: "ready",
      from: "west-bengal",
      pmin: "25",
      pmax: "100",
      pcur: "GBP",
      gi: "1",
      tier: "verified",
      sort: "popular",
      sub: "sarees",
    });
    const href = buildCategoryHref("textiles", q);
    const params = Object.fromEntries(new URLSearchParams(href.split("?")[1]));
    expect(parseCategoryQuery(params)).toEqual({ ...q, page: 1 });
  });

  it("omits the price currency when no price is set", () => {
    const params = new URLSearchParams();
    writeBrowseParams(params, { ...EMPTY_FILTERS, priceCurrency: "USD" });
    expect(params.toString()).toBe("");
  });

  it("keeps the words and drops the default sort on search", () => {
    expect(
      buildSearchHref({ ...parseSearchQuery({ q: "pashmina" }), avail: "ready" } as never),
    ).toBe("/search?q=pashmina");
    const q = parseSearchQuery({ q: "pashmina", avail: "ready" });
    expect(buildSearchHref(q)).toBe("/search?q=pashmina&avail=ready");
  });

  it("removing a facet drops only that facet (and order drops its cap)", () => {
    const f = parseBrowseFilters({ order: "bulk", moq: "25", avail: "ready", gi: "1" });
    expect(countActiveFilters(f)).toBe(4);
    const noOrder = withoutFilter(f, "order");
    expect(noOrder).toMatchObject({ orderMode: null, moqMax: null, availability: "ready" });
    expect(countActiveFilters(withoutFilter(f, "gi"))).toBe(3);
  });
});

describe("priceBands", () => {
  it("are open at both ends and contiguous", () => {
    const bands = priceBands("USD");
    expect(bands[0]).toEqual([null, 25]);
    expect(bands.at(-1)).toEqual([500, null]);
    for (let i = 1; i < bands.length; i++) expect(bands[i][0]).toBe(bands[i - 1][1]);
  });
});

describe("priceBoundsInrMinor — filter on the price the buyer SEES", () => {
  const fx = staticFxSnapshot();
  const shown = (inr: number) => convertInrMinor(inr, "USD", fx);

  it("is exact in rupees", () => {
    expect(
      priceBoundsInrMinor({ priceMin: 1000, priceMax: 2500, priceCurrency: "INR" }, fx),
    ).toEqual({ min: 100_000, max: 250_000 });
  });

  it("keeps a $100.00 card and drops a $100.01 one", () => {
    const { max } = priceBoundsInrMinor(
      { priceMin: null, priceMax: 100, priceCurrency: "USD" },
      fx,
    );
    expect(max).not.toBeNull();
    expect(shown(max as number)).toBeLessThanOrEqual(10_000);
    expect(shown((max as number) + 1)).toBeGreaterThan(10_000);
  });

  it("keeps a $25.00 card at the bottom of a band and drops $24.99", () => {
    const { min } = priceBoundsInrMinor({ priceMin: 25, priceMax: null, priceCurrency: "USD" }, fx);
    expect(min).not.toBeNull();
    expect(shown(min as number)).toBeGreaterThanOrEqual(2_500);
    expect(shown((min as number) - 1)).toBeLessThan(2_500);
  });
});

describe("Indian states", () => {
  it("normalise what sellers actually type", () => {
    expect(normalizeIndianState("Rajasthan")?.slug).toBe("rajasthan");
    expect(normalizeIndianState("  rajasthan ")?.slug).toBe("rajasthan");
    expect(normalizeIndianState("RJ")?.slug).toBe("rajasthan");
    expect(normalizeIndianState("T.N.")?.slug).toBe("tamil-nadu");
    expect(normalizeIndianState("Orissa")?.name).toBe("Odisha");
    expect(normalizeIndianState("J&K")?.slug).toBe("jammu-kashmir");
    expect(normalizeIndianState("Gotham")).toBeNull();
    expect(normalizeIndianState(null)).toBeNull();
  });

  it("list every spelling the SQL filter must match", () => {
    const tn = indianStateBySlug("tamil-nadu");
    expect(tn).not.toBeNull();
    const spellings = stateSpellings(tn as NonNullable<typeof tn>);
    expect(spellings).toContain("tamil nadu");
    expect(spellings).toContain("tn");
    expect(spellings).toContain("tamilnadu");
  });
});
