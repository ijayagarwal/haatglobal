import { describe, expect, it } from "vitest";
import {
  buildSellerFilterHref,
  isDefaultFilters,
  parseSellerFilters,
  type SellerFilters,
} from "@/lib/admin/seller-filters";

const NEUTRAL: SellerFilters = { status: "all", tier: "any", flag: "any", sort: "newest" };

describe("parseSellerFilters", () => {
  it("defaults to an unfiltered list", () => {
    expect(parseSellerFilters({})).toEqual(NEUTRAL);
  });

  it("reads each dimension independently", () => {
    expect(parseSellerFilters({ status: "pending", tier: "trade", flag: "no_bank" })).toEqual({
      status: "pending",
      tier: "trade",
      flag: "no_bank",
      sort: "newest",
    });
  });

  it("falls back to neutral on junk rather than throwing", () => {
    // A hand-edited or stale query string must show the unfiltered list, not
    // an error page.
    expect(parseSellerFilters({ status: "'; drop table sellers; --" }).status).toBe("all");
    expect(parseSellerFilters({ tier: ["trade", "new"] }).tier).toBe("any");
    expect(parseSellerFilters({ sort: "sideways" }).sort).toBe("newest");
  });
});

describe("buildSellerFilterHref", () => {
  it("omits neutral values so a shared URL says only what it filters", () => {
    expect(buildSellerFilterHref(NEUTRAL, "", "status", "all")).toBe("/admin/sellers");
  });

  it("sets one dimension without disturbing the others", () => {
    const current: SellerFilters = { ...NEUTRAL, status: "pending" };
    const href = buildSellerFilterHref(current, "", "tier", "trade");
    expect(href).toContain("status=pending");
    expect(href).toContain("tier=trade");
  });

  it("treats a click on the active chip as a toggle off", () => {
    // A filter should be its own off-switch — nobody should have to hunt for
    // a reset button.
    const current: SellerFilters = { ...NEUTRAL, status: "pending" };
    expect(buildSellerFilterHref(current, "", "status", "pending")).toBe("/admin/sellers");
  });

  it("keeps the search term across a filter change", () => {
    const href = buildSellerFilterHref(NEUTRAL, "neelkanth", "status", "approved");
    expect(href).toContain("q=neelkanth");
    expect(href).toContain("status=approved");
  });

  it("composes review status with an operational flag", () => {
    // The queue actually worth working: waiting on review AND blocked on a
    // missing bank account.
    const current = parseSellerFilters({ status: "pending" });
    const href = buildSellerFilterHref(current, "", "flag", "no_bank");
    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("status")).toBe("pending");
    expect(params.get("flag")).toBe("no_bank");
  });
});

describe("isDefaultFilters", () => {
  it("recognises the unfiltered state", () => {
    expect(isDefaultFilters(NEUTRAL)).toBe(true);
    expect(isDefaultFilters({ ...NEUTRAL, flag: "note_open" })).toBe(false);
  });
});
