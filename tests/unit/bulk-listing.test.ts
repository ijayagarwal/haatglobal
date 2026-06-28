import { describe, expect, it } from "vitest";
import { csvToRecords } from "@/lib/seller/bulk-csv";
import {
  bulkTemplateCsv,
  missingRequiredHeaders,
  validateBulkRecords,
} from "@/lib/seller/bulk-listing";

const SLUGS = new Set(["textiles", "ceramics"]);

function row(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    title: "Hand-block printed cotton table runner",
    description:
      "Hand-block printed in Bagru, Rajasthan on pure cotton with natural dyes and a hand-rolled hem.",
    category_slug: "textiles",
    custom_category: "",
    price_inr: "1499",
    hs_code: "6302",
    weight_g: "300",
    length_cm: "180",
    width_cm: "45",
    height_cm: "1",
    availability: "stock",
    stock_qty: "25",
    gi_region: "",
    ...overrides,
  };
}

describe("validateBulkRecords", () => {
  it("accepts a fully-filled row and coerces numbers", () => {
    const [r] = validateBulkRecords([row()], SLUGS);
    expect(r.ok).toBe(true);
    expect(r.data?.priceInr).toBe(1499);
    expect(r.data?.weightG).toBe(300);
    expect(r.data?.categorySlug).toBe("textiles");
    expect(r.data?.availability).toBe("stock");
    expect(r.data?.stockQty).toBe(25);
  });

  it("flags a too-short title and a bad HS code together", () => {
    const [r] = validateBulkRecords([row({ title: "Short", hs_code: "12" })], SLUGS);
    expect(r.ok).toBe(false);
    const fields = r.errors.map((e) => e.field);
    expect(fields).toContain("title");
    expect(fields).toContain("hsCode");
  });

  it("rejects an unknown category slug", () => {
    const [r] = validateBulkRecords([row({ category_slug: "nope" })], SLUGS);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "categorySlug")).toBe(true);
  });

  it("accepts a custom category when the slug is blank", () => {
    const [r] = validateBulkRecords(
      [row({ category_slug: "", custom_category: "Tech gadgets" })],
      SLUGS,
    );
    expect(r.ok).toBe(true);
    expect(r.data?.categorySlug).toBeUndefined();
    expect(r.data?.customCategory).toBe("Tech gadgets");
  });

  it("requires a category — both slug and custom blank is an error", () => {
    const [r] = validateBulkRecords([row({ category_slug: "", custom_category: "" })], SLUGS);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "categorySlug")).toBe(true);
  });

  it("made-to-order needs no stock; ready stock without a quantity is rejected", () => {
    const [mto] = validateBulkRecords(
      [row({ availability: "made_to_order", stock_qty: "" })],
      SLUGS,
    );
    expect(mto.ok).toBe(true);
    expect(mto.data?.availability).toBe("made_to_order");

    const [noStock] = validateBulkRecords([row({ availability: "stock", stock_qty: "" })], SLUGS);
    expect(noStock.ok).toBe(false);
    expect(noStock.errors.some((e) => e.field === "stockQty")).toBe(true);
  });

  it("rejects a non-numeric price", () => {
    const [r] = validateBulkRecords([row({ price_inr: "free" })], SLUGS);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "priceInr")).toBe(true);
  });

  it("numbers rows from 1 in file order", () => {
    const rows = validateBulkRecords([row(), row({ title: "Short" })], SLUGS);
    expect(rows[0].rowNumber).toBe(1);
    expect(rows[1].rowNumber).toBe(2);
  });
});

describe("missingRequiredHeaders", () => {
  it("returns nothing when all required headers are present", () => {
    expect(missingRequiredHeaders(Object.keys(row()))).toEqual([]);
  });

  it("lists the required headers that are absent", () => {
    const missing = missingRequiredHeaders(["title", "description"]);
    expect(missing).toContain("price_inr");
    expect(missing).toContain("hs_code");
    expect(missing).not.toContain("title");
  });
});

describe("bulkTemplateCsv", () => {
  it("round-trips through the parser into one valid example row", () => {
    const { headers, records } = csvToRecords(bulkTemplateCsv());
    expect(headers).toContain("title");
    expect(records).toHaveLength(1);
    // The example uses custom_category, so it validates against any taxonomy.
    const [r] = validateBulkRecords(records, new Set());
    expect(r.ok).toBe(true);
  });
});
