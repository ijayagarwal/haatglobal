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

describe("subcategory shelves + sizes", () => {
  // The live taxonomy — apparel defines shelves, incl. size-required ones.
  const LIVE = new Set(["apparel", "jewellery", "textiles"]);

  it("requires a shelf when the category defines shelves", () => {
    const [r] = validateBulkRecords(
      [row({ category_slug: "apparel", subcategory_slug: "" })],
      LIVE,
    );
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "subcategorySlug")).toBe(true);
  });

  it("rejects a shelf that belongs to a different category", () => {
    const [r] = validateBulkRecords(
      [row({ category_slug: "jewellery", subcategory_slug: "mens-fashion" })],
      LIVE,
    );
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "subcategorySlug")).toBe(true);
  });

  it("clothing shelves demand sizes; each size becomes data", () => {
    const missing = validateBulkRecords(
      [row({ category_slug: "apparel", subcategory_slug: "womens-fashion", sizes: "" })],
      LIVE,
    )[0];
    expect(missing.ok).toBe(false);
    expect(missing.errors.some((e) => e.field === "sizes")).toBe(true);

    const good = validateBulkRecords(
      [row({ category_slug: "apparel", subcategory_slug: "womens-fashion", sizes: "S, M, L, S" })],
      LIVE,
    )[0];
    expect(good.ok).toBe(true);
    expect(good.data?.sizes).toEqual(["S", "M", "L"]); // deduped
  });

  it("rejects made_to_order for sized clothing rows", () => {
    const [r] = validateBulkRecords(
      [
        row({
          category_slug: "apparel",
          subcategory_slug: "mens-fashion",
          sizes: "M,L",
          availability: "made_to_order",
          stock_qty: "",
        }),
      ],
      LIVE,
    );
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "availability")).toBe(true);
  });

  it("accepts a jewellery shelf without sizes", () => {
    const [r] = validateBulkRecords(
      [row({ category_slug: "jewellery", subcategory_slug: "earrings" })],
      LIVE,
    );
    expect(r.ok).toBe(true);
    expect(r.data?.subcategorySlug).toBe("earrings");
    expect(r.data?.sizes).toEqual([]);
  });

  it("a shelf without a valid category is an error", () => {
    const [r] = validateBulkRecords(
      [row({ category_slug: "", custom_category: "Brassware", subcategory_slug: "earrings" })],
      LIVE,
    );
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "subcategorySlug")).toBe(true);
  });
});

describe("bulk wholesale / RFQ columns", () => {
  it("parses rfq_enabled + rfq_min_qty and a private seller_note", () => {
    const [r] = validateBulkRecords(
      [
        row({
          rfq_enabled: "yes",
          rfq_min_qty: "50",
          seller_note: "Shelf B3; pack in bubble wrap.",
        }),
      ],
      SLUGS,
    );
    expect(r.ok).toBe(true);
    expect(r.data?.rfqEnabled).toBe(true);
    expect(r.data?.rfqMinQty).toBe(50);
    expect(r.data?.bulkOnly).toBe(false);
    expect(r.data?.sellerNote).toBe("Shelf B3; pack in bubble wrap.");
  });

  it("treats bulk_only=yes as a boolean and still requires rfq_min_qty", () => {
    const [missing] = validateBulkRecords([row({ bulk_only: "yes" })], SLUGS);
    expect(missing.ok).toBe(false);
    expect(missing.errors.some((e) => e.field === "rfqMinQty")).toBe(true);

    const [ok] = validateBulkRecords([row({ bulk_only: "yes", rfq_min_qty: "100" })], SLUGS);
    expect(ok.ok).toBe(true);
    expect(ok.data?.bulkOnly).toBe(true);
    expect(ok.data?.rfqMinQty).toBe(100);
  });

  it("does not fall into the Boolean('false') trap", () => {
    const [r] = validateBulkRecords([row({ rfq_enabled: "false", bulk_only: "no" })], SLUGS);
    expect(r.ok).toBe(true);
    expect(r.data?.rfqEnabled).toBe(false);
    expect(r.data?.bulkOnly).toBe(false);
  });
});

describe("bulk image_urls column", () => {
  it("parses multiple links, keeping order (first is the hero)", () => {
    const [r] = validateBulkRecords(
      [row({ image_urls: "https://a.com/1.jpg | https://a.com/2.jpg" })],
      SLUGS,
    );
    expect(r.ok).toBe(true);
    expect(r.data?.imageUrls.urls).toEqual(["https://a.com/1.jpg", "https://a.com/2.jpg"]);
  });

  it("leaves the row valid with no links at all — the column is optional", () => {
    const [r] = validateBulkRecords([row()], SLUGS);
    expect(r.ok).toBe(true);
    expect(r.data?.imageUrls.urls).toEqual([]);
  });

  it("fails the row on a bad link rather than dropping it silently", () => {
    const [r] = validateBulkRecords([row({ image_urls: "http://insecure.com/1.jpg" })], SLUGS);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "imageUrls")).toBe(true);
  });
});

describe("bulk weight + size units", () => {
  // The current template: unit-aware columns.
  function unitRow(overrides: Record<string, string> = {}): Record<string, string> {
    const { weight_g: _w, length_cm: _l, width_cm: _wd, height_cm: _h, ...rest } = row();
    return {
      ...rest,
      weight: "1.25",
      weight_unit: "ct",
      length: "6.5",
      width: "5",
      height: "3.2",
      dimension_unit: "mm",
      ...overrides,
    };
  }

  it("takes decimals in carats + mm and derives shipping grams and cm", () => {
    const [r] = validateBulkRecords([unitRow()], SLUGS);
    expect(r.ok).toBe(true);
    expect(r.data?.weightValue).toBe(1.25);
    expect(r.data?.weightUnit).toBe("ct");
    expect(r.data?.weightG).toBe(1);
    expect(r.data?.lengthCm).toBe(0.65);
    expect(r.data?.dimensionUnit).toBe("mm");
  });

  it("treats blank units as grams and centimetres, case-insensitively", () => {
    const [blank] = validateBulkRecords(
      [unitRow({ weight: "24.5", weight_unit: "", dimension_unit: "" })],
      SLUGS,
    );
    expect(blank.ok).toBe(true);
    expect(blank.data?.weightUnit).toBe("g");
    expect(blank.data?.weightG).toBe(25);
    expect(blank.data?.dimensionUnit).toBe("cm");
    const [upper] = validateBulkRecords([unitRow({ weight_unit: "KG", weight: "2.4" })], SLUGS);
    expect(upper.data?.weightG).toBe(2400);
  });

  it("names a bad unit in the error", () => {
    const [r] = validateBulkRecords([unitRow({ weight_unit: "tola" })], SLUGS);
    expect(r.ok).toBe(false);
    expect(r.errors.find((e) => e.field === "weightUnit")?.message).toMatch(/weight_unit/);
  });

  it("still imports files from the older grams/cm template, now with decimals", () => {
    const [r] = validateBulkRecords([row({ weight_g: "0.4", length_cm: "1.5" })], SLUGS);
    expect(r.ok).toBe(true);
    expect(r.data?.weightUnit).toBe("g");
    expect(r.data?.weightG).toBe(1);
    expect(r.data?.lengthCm).toBe(1.5);
    expect(r.data?.dimensionUnit).toBe("cm");
  });

  it("accepts either header set as complete", () => {
    expect(missingRequiredHeaders(Object.keys(unitRow()))).toEqual([]);
    expect(missingRequiredHeaders(Object.keys(row()))).toEqual([]);
    expect(missingRequiredHeaders(["title", "description", "price_inr", "hs_code"])).toEqual([
      "weight",
      "length",
      "width",
      "height",
    ]);
  });

  it("rejects an over-weight parcel", () => {
    const [r] = validateBulkRecords([unitRow({ weight: "80", weight_unit: "kg" })], SLUGS);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.field === "weightValue")).toBe(true);
  });
});

describe("bulkTemplateCsv", () => {
  it("round-trips through the parser into two valid example rows", () => {
    const { headers, records } = csvToRecords(bulkTemplateCsv());
    expect(headers).toContain("title");
    expect(headers).toContain("subcategory_slug");
    expect(headers).toContain("sizes");
    expect(records).toHaveLength(2);
    // Examples use the live taxonomy slugs (apparel + jewellery).
    const rows = validateBulkRecords(records, new Set(["apparel", "jewellery"]));
    expect(rows.every((r) => r.ok)).toBe(true);
    expect(rows[0].data?.sizes).toEqual(["S", "M", "L", "XL"]);
    expect(rows[1].data?.subcategorySlug).toBe("earrings");
    // The jewellery example shows decimals in grams and a size in mm.
    expect(rows[1].data?.weightValue).toBe(24.5);
    expect(rows[1].data?.dimensionUnit).toBe("mm");
    expect(headers).toContain("weight_unit");
  });
});
