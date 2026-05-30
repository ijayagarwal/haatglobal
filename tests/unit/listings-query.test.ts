// @vitest-environment node
// Pure URL-state parser — no DB / network.

import { describe, expect, it } from "vitest";
import { buildListingsHref, PAGE_SIZE, parseListingsQuery } from "@/lib/seller/listings-query";

describe("parseListingsQuery", () => {
  it("defaults a bare URL", () => {
    const q = parseListingsQuery({});
    expect(q).toEqual({
      status: "all",
      category: null,
      q: "",
      sort: "recent",
      page: 1,
    });
  });

  it("accepts a known status, rejects unknown ones", () => {
    expect(parseListingsQuery({ status: "published" }).status).toBe("published");
    expect(parseListingsQuery({ status: "archived" }).status).toBe("archived");
    expect(parseListingsQuery({ status: "wat" }).status).toBe("all");
  });

  it("accepts a known sort, falls back to recent", () => {
    expect(parseListingsQuery({ sort: "views" }).sort).toBe("views");
    expect(parseListingsQuery({ sort: "orders" }).sort).toBe("orders");
    expect(parseListingsQuery({ sort: "alphabetical" }).sort).toBe("recent");
  });

  it("treats a blank category as null", () => {
    expect(parseListingsQuery({ category: "" }).category).toBeNull();
    expect(parseListingsQuery({ category: "  " }).category).toBeNull();
    expect(parseListingsQuery({ category: "handwoven-textiles" }).category).toBe(
      "handwoven-textiles",
    );
  });

  it("trims the search query", () => {
    expect(parseListingsQuery({ q: "  banarasi  " }).q).toBe("banarasi");
  });

  it("clamps page to [1, 1000]", () => {
    expect(parseListingsQuery({ page: "0" }).page).toBe(1);
    expect(parseListingsQuery({ page: "-3" }).page).toBe(1);
    expect(parseListingsQuery({ page: "abc" }).page).toBe(1);
    expect(parseListingsQuery({ page: "5" }).page).toBe(5);
    expect(parseListingsQuery({ page: "100000" }).page).toBe(1000);
  });

  it("takes the first value when a key is repeated", () => {
    expect(parseListingsQuery({ status: ["draft", "published"] }).status).toBe("draft");
  });
});

describe("buildListingsHref", () => {
  it("omits defaults", () => {
    expect(buildListingsHref({})).toBe("/seller/listings");
    expect(buildListingsHref({ status: "all" })).toBe("/seller/listings");
    expect(buildListingsHref({ sort: "recent" })).toBe("/seller/listings");
    expect(buildListingsHref({ page: 1 })).toBe("/seller/listings");
  });

  it("emits non-default params", () => {
    expect(
      buildListingsHref({
        status: "published",
        sort: "views",
        category: "handwoven-textiles",
        q: "banarasi",
        page: 3,
      }),
    ).toBe(
      "/seller/listings?status=published&category=handwoven-textiles&q=banarasi&sort=views&page=3",
    );
  });

  it("URL-encodes the search query", () => {
    expect(buildListingsHref({ q: "blue pottery" })).toBe("/seller/listings?q=blue+pottery");
  });
});

describe("PAGE_SIZE", () => {
  it("matches the spec (25 per page)", () => {
    expect(PAGE_SIZE).toBe(25);
  });
});
