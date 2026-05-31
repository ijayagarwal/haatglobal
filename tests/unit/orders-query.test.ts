import { describe, expect, it } from "vitest";
import {
  buildOrdersHref,
  dateCutoffFor,
  parseOrdersQuery,
  statusValuesFor,
} from "@/lib/buyer/orders-query";

describe("parseOrdersQuery", () => {
  it("returns defaults for an empty querystring", () => {
    expect(parseOrdersQuery({})).toEqual({
      status: "all",
      date: "all",
      page: 1,
    });
  });

  it("accepts every status bucket exactly once", () => {
    expect(parseOrdersQuery({ status: "active" }).status).toBe("active");
    expect(parseOrdersQuery({ status: "delivered" }).status).toBe("delivered");
    expect(parseOrdersQuery({ status: "cancelled" }).status).toBe("cancelled");
  });

  it("falls back to 'all' on an unknown status / date bucket", () => {
    expect(parseOrdersQuery({ status: "unknown" }).status).toBe("all");
    expect(parseOrdersQuery({ date: "yearly" }).date).toBe("all");
  });

  it("clamps page to [1, 1000]", () => {
    expect(parseOrdersQuery({ page: "0" }).page).toBe(1);
    expect(parseOrdersQuery({ page: "-2" }).page).toBe(1);
    expect(parseOrdersQuery({ page: "abc" }).page).toBe(1);
    expect(parseOrdersQuery({ page: "9999" }).page).toBe(1000);
    expect(parseOrdersQuery({ page: "3" }).page).toBe(3);
  });

  it("takes only the first value when an array sneaks through", () => {
    expect(parseOrdersQuery({ status: ["active", "delivered"] }).status).toBe("active");
  });
});

describe("buildOrdersHref", () => {
  it("emits a bare path when defaults", () => {
    expect(buildOrdersHref({})).toBe("/account/orders");
  });

  it("omits parts that are at the default", () => {
    expect(buildOrdersHref({ status: "active" })).toBe("/account/orders?status=active");
    expect(buildOrdersHref({ date: "30d" })).toBe("/account/orders?date=30d");
    expect(buildOrdersHref({ page: 3 })).toBe("/account/orders?page=3");
  });

  it("round-trips through parse → build → parse", () => {
    const start = { status: "active" as const, date: "90d" as const, page: 2 };
    const href = buildOrdersHref(start);
    const search = href.split("?")[1] ?? "";
    const raw = Object.fromEntries(new URLSearchParams(search).entries());
    expect(parseOrdersQuery(raw)).toEqual(start);
  });
});

describe("statusValuesFor", () => {
  it("returns null for 'all' (no DB filter)", () => {
    expect(statusValuesFor("all")).toBeNull();
  });

  it("groups in-flight statuses under 'active'", () => {
    expect(statusValuesFor("active")?.sort()).toEqual(
      ["paid", "pending", "processing", "shipped"].sort(),
    );
  });

  it("groups cancelled + refunded together (both 'closed')", () => {
    expect(statusValuesFor("cancelled")).toEqual(["cancelled", "refunded"]);
  });
});

describe("dateCutoffFor", () => {
  it("returns null for 'all'", () => {
    expect(dateCutoffFor("all")).toBeNull();
  });

  it("30d → exactly 30 days before now", () => {
    const now = new Date(2026, 5, 31, 12, 0, 0);
    const cutoff = dateCutoffFor("30d", now);
    expect(cutoff).not.toBeNull();
    if (!cutoff) return;
    const diffDays = (now.getTime() - cutoff.getTime()) / (24 * 60 * 60 * 1000);
    expect(diffDays).toBe(30);
  });

  it("90d → exactly 90 days before now", () => {
    const now = new Date(2026, 5, 31);
    const cutoff = dateCutoffFor("90d", now);
    if (!cutoff) throw new Error("expected cutoff");
    const diffDays = (now.getTime() - cutoff.getTime()) / (24 * 60 * 60 * 1000);
    expect(diffDays).toBe(90);
  });
});
