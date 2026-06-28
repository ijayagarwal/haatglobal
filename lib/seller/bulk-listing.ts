/**
 * Bulk-listing import — shared schema, validation, and template.
 *
 * Pure (no "use server" / no DB): the same code validates rows in the
 * browser preview AND on the server before insert, so the seller sees the
 * exact errors the server would raise. The per-field rules mirror the
 * single-listing editor (lib/seller/listing-schemas.ts) so a bulk-created
 * draft is publish-ready except for photos — which a CSV can't carry.
 *
 * Each valid row becomes a DRAFT product. Publishing still runs through the
 * normal review flow (photos, admin approval, restricted-goods scan) per
 * listing — bulk speeds up data entry, it doesn't bypass the gates.
 */

import { z } from "zod";

/** CSV columns, in template order. Header matching is case-insensitive. */
export const BULK_COLUMNS = [
  "title",
  "description",
  "category_slug",
  "custom_category",
  "price_inr",
  "hs_code",
  "weight_g",
  "length_cm",
  "width_cm",
  "height_cm",
  "availability",
  "stock_qty",
  "gi_region",
] as const;

/** Columns a file MUST contain to be importable (the rest are optional). */
export const REQUIRED_BULK_HEADERS = [
  "title",
  "description",
  "price_inr",
  "hs_code",
  "weight_g",
  "length_cm",
  "width_cm",
  "height_cm",
] as const;

export const BULK_AVAILABILITY = ["stock", "made_to_order"] as const;

/** Hard cap per import — keeps the Server Action payload + insert bounded. */
export const MAX_BULK_ROWS = 200;

/**
 * Row schema factory. Takes the set of valid (active) category slugs so a
 * mistyped slug is caught at validation time rather than silently dropping
 * the category. Mirrors the editor's numeric caps + HS-code rule.
 */
export function buildBulkRowSchema(validSlugs: ReadonlySet<string>) {
  return z
    .object({
      title: z
        .string()
        .trim()
        .min(10, "Title needs at least 10 characters.")
        .max(120, "Keep the title under 120 characters."),
      description: z
        .string()
        .trim()
        .min(50, "Description needs at least 50 characters.")
        .max(2000, "Keep the description under 2000 characters."),
      categorySlug: z.string().trim().max(64).optional(),
      customCategory: z
        .string()
        .trim()
        .max(60, "Keep the category name under 60 characters.")
        .optional(),
      priceInr: z.coerce
        .number({ message: "price_inr must be a whole number of rupees." })
        .int("price_inr must be a whole number (no paise).")
        .positive("price_inr must be greater than 0.")
        .max(10_000_000, "price_inr looks too large."),
      hsCode: z
        .string()
        .trim()
        .regex(/^[0-9]{4,8}$/, "hs_code is 4–8 digits."),
      weightG: z.coerce
        .number({ message: "weight_g must be a number (grams)." })
        .int("weight_g must be a whole number of grams.")
        .positive("weight_g must be greater than 0.")
        .max(100_000, "weight_g looks too large."),
      lengthCm: z.coerce
        .number({ message: "length_cm must be a number (cm)." })
        .positive("length_cm must be greater than 0.")
        .max(1000, "length_cm looks too large."),
      widthCm: z.coerce
        .number({ message: "width_cm must be a number (cm)." })
        .positive("width_cm must be greater than 0.")
        .max(1000, "width_cm looks too large."),
      heightCm: z.coerce
        .number({ message: "height_cm must be a number (cm)." })
        .positive("height_cm must be greater than 0.")
        .max(1000, "height_cm looks too large."),
      availability: z.enum(BULK_AVAILABILITY).default("stock"),
      stockQty: z.coerce
        .number({ message: "stock_qty must be a whole number." })
        .int("stock_qty must be a whole number.")
        .min(0, "stock_qty can't be negative.")
        .max(1_000_000, "stock_qty looks too large.")
        .optional(),
      giRegion: z.string().trim().max(80, "Keep the GI name under 80 characters.").optional(),
    })
    .superRefine((data, ctx) => {
      // Category: a known slug, or a free-text custom name. One is required.
      if (data.categorySlug) {
        if (!validSlugs.has(data.categorySlug)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["categorySlug"],
            message: `Unknown category_slug "${data.categorySlug}". Use one from the reference, or leave it blank and set custom_category.`,
          });
        }
      } else if (!data.customCategory) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["categorySlug"],
          message: "Set category_slug (from the reference) or custom_category.",
        });
      }
      // Ready stock must carry a sellable quantity; made-to-order needs none.
      if (data.availability === "stock" && (data.stockQty === undefined || data.stockQty < 1)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["stockQty"],
          message: "Set stock_qty (1 or more), or set availability to made_to_order.",
        });
      }
    });
}

export type BulkRowData = z.infer<ReturnType<typeof buildBulkRowSchema>>;

/**
 * Map a header-keyed CSV record to the schema's input shape. Empty optional
 * cells become `undefined` (so defaults + optionality apply); required cells
 * pass through as strings and let z.coerce surface a typed error.
 */
export function recordToRowInput(rec: Record<string, string>) {
  const val = (k: string) => (rec[k] ?? "").trim();
  const opt = (k: string) => {
    const v = val(k);
    return v === "" ? undefined : v;
  };
  return {
    title: val("title"),
    description: val("description"),
    categorySlug: opt("category_slug"),
    customCategory: opt("custom_category"),
    priceInr: val("price_inr"),
    hsCode: val("hs_code"),
    weightG: val("weight_g"),
    lengthCm: val("length_cm"),
    widthCm: val("width_cm"),
    heightCm: val("height_cm"),
    availability: opt("availability"),
    stockQty: opt("stock_qty"),
    giRegion: opt("gi_region"),
  };
}

export type BulkRowResult = {
  /** 1-based data-row number (excludes the header), for human messages. */
  rowNumber: number;
  title: string;
  ok: boolean;
  data?: BulkRowData;
  errors: Array<{ field: string; message: string }>;
};

/** Validate every record against the row schema. Order is preserved. */
export function validateBulkRecords(
  records: Array<Record<string, string>>,
  validSlugs: ReadonlySet<string>,
): BulkRowResult[] {
  const schema = buildBulkRowSchema(validSlugs);
  return records.map((rec, idx) => {
    const title = (rec.title ?? "").trim();
    const parsed = schema.safeParse(recordToRowInput(rec));
    if (parsed.success) {
      return { rowNumber: idx + 1, title, ok: true, data: parsed.data, errors: [] };
    }
    const errors = parsed.error.issues.map((i) => ({
      field: String(i.path[0] ?? "row"),
      message: i.message,
    }));
    return { rowNumber: idx + 1, title, ok: false, errors };
  });
}

/** Which required headers are missing from an uploaded file (empty = OK). */
export function missingRequiredHeaders(headers: string[]): string[] {
  const present = new Set(headers.map((h) => h.trim().toLowerCase()));
  return REQUIRED_BULK_HEADERS.filter((h) => !present.has(h));
}

/** Quote a CSV cell only when it contains a comma, quote, or newline. */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Downloadable template: the header row plus one worked example so the
 * format is obvious. The example uses custom_category (always valid,
 * taxonomy-independent); the UI tells sellers to replace or delete it.
 */
export function bulkTemplateCsv(): string {
  const header = (BULK_COLUMNS as readonly string[]).join(",");
  const example = [
    "Hand-block printed cotton table runner, 180cm",
    "Hand-block printed in Bagru, Rajasthan using natural dyes on pure cotton. Each runner is finished with a hand-rolled hem and sized for a six-seater table.",
    "", // category_slug — left blank in favour of custom_category below
    "Table linen",
    "1499",
    "6302",
    "300",
    "180",
    "45",
    "1",
    "stock",
    "25",
    "",
  ]
    .map(csvCell)
    .join(",");
  return `${header}\r\n${example}\r\n`;
}
