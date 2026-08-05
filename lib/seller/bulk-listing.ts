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
import {
  findSubcategory,
  subcategoriesFor,
  subcategoryRequiresSize,
} from "@/lib/categories/subcategories";
import { parseImageUrlsCell } from "./image-url";

/** CSV columns, in template order. Header matching is case-insensitive. */
export const BULK_COLUMNS = [
  "title",
  "description",
  "category_slug",
  "subcategory_slug",
  "custom_category",
  "price_inr",
  "hs_code",
  "weight_g",
  "length_cm",
  "width_cm",
  "height_cm",
  "availability",
  "stock_qty",
  "sizes",
  "gi_region",
  // Wholesale / RFQ + private note (all optional). rfq_enabled and bulk_only
  // accept true/false/yes/no/1/0; either one needs rfq_min_qty. bulk_only
  // implies rfq (a wholesale-only piece sells only via quote).
  "rfq_enabled",
  "rfq_min_qty",
  "bulk_only",
  "seller_note",
  // Optional external image links, for sellers whose photos already live on
  // their own site or a CDN. Comma/pipe/space separated, up to 10. A CSV
  // can't carry files, so this is the only way a bulk row arrives with
  // photos already attached.
  "image_urls",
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
      subcategorySlug: z.string().trim().max(64).optional(),
      // Wholesale / RFQ. Booleans accept true/false/yes/no/1/0; blank = off.
      rfqEnabled: z
        .string()
        .optional()
        .transform((v) => parseBoolCell(v)),
      rfqMinQty: z.coerce
        .number({ message: "rfq_min_qty must be a whole number." })
        .int("rfq_min_qty must be a whole number.")
        .min(1, "rfq_min_qty must be at least 1.")
        .max(10_000_000, "rfq_min_qty looks too large.")
        .optional(),
      bulkOnly: z
        .string()
        .optional()
        .transform((v) => parseBoolCell(v)),
      // Private note — visible only to the seller (never buyers).
      sellerNote: z.string().trim().max(1000, "Keep the note under 1000 characters.").optional(),
      // External image links. Parsed + validated per URL; bad entries are
      // reported on the row rather than silently dropped.
      imageUrls: z
        .string()
        .trim()
        .max(4000, "Too many image links for one row.")
        .optional()
        .transform((v) => parseImageUrlsCell(v)),
      // Comma-separated size list for clothing rows, e.g. "S,M,L,XL".
      // Parsed + deduped; each size becomes a variant on import.
      sizes: z
        .string()
        .trim()
        .max(200, "Keep the sizes list short (e.g. S,M,L,XL).")
        .optional()
        .transform((v) => parseSizesCell(v)),
    })
    .superRefine((data, ctx) => {
      // Surface each rejected image link on the row — a silently dropped
      // photo is worse than a flagged one, because the seller only finds out
      // when the listing shows up blank.
      for (const message of data.imageUrls.errors) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["imageUrls"],
          message,
        });
      }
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
      // Wholesale: either flag needs a minimum quantity for the quote.
      if ((data.rfqEnabled || data.bulkOnly) && data.rfqMinQty === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rfqMinQty"],
          message: "Set rfq_min_qty when rfq_enabled or bulk_only is on.",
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
      // Subcategory shelf — required when the category defines shelves;
      // must belong to the category when given.
      if (data.categorySlug && validSlugs.has(data.categorySlug)) {
        const shelves = subcategoriesFor(data.categorySlug);
        if (shelves.length > 0 && !data.subcategorySlug) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["subcategorySlug"],
            message: `Set subcategory_slug for ${data.categorySlug} — one of: ${shelves.map((x) => x.slug).join(", ")}.`,
          });
        }
        if (data.subcategorySlug && !findSubcategory(data.categorySlug, data.subcategorySlug)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["subcategorySlug"],
            message: `"${data.subcategorySlug}" isn't a shelf of ${data.categorySlug}. Use one of: ${shelves.map((x) => x.slug).join(", ")}.`,
          });
        }
        // Apparel shelves: sizes are mandatory (Google requires a size on
        // every clothing offer, and buyers can't order a dress without one).
        if (subcategoryRequiresSize(data.categorySlug, data.subcategorySlug)) {
          if (data.sizes.length === 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["sizes"],
              message: 'Clothing rows need sizes — e.g. "S,M,L,XL". Each size becomes a variant.',
            });
          }
          if (data.availability === "made_to_order") {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["availability"],
              message:
                "Clothing rows use ready stock with per-size quantity — made_to_order isn't supported for sized items in bulk.",
            });
          }
        }
      } else if (data.subcategorySlug) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["subcategorySlug"],
          message: "subcategory_slug needs a valid category_slug on the same row.",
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
    subcategorySlug: opt("subcategory_slug"),
    sizes: opt("sizes"),
    rfqEnabled: opt("rfq_enabled"),
    rfqMinQty: opt("rfq_min_qty"),
    bulkOnly: opt("bulk_only"),
    sellerNote: opt("seller_note"),
    imageUrls: opt("image_urls"),
  };
}

/**
 * Parse a boolean CSV cell. Truthy: true / yes / y / 1 (case-insensitive).
 * Everything else (including blank and "false") is false — never the
 * Boolean("false") === true trap that z.coerce.boolean would spring.
 */
export function parseBoolCell(raw: string | undefined): boolean {
  if (!raw) return false;
  return /^(true|yes|y|1)$/i.test(raw.trim());
}

/**
 * Parse a sizes cell ("S,M,L" / "S | M | L" / "38;40;42") into a clean,
 * deduped list. Case is preserved ("M" stays "M"); max 12 sizes, each up to
 * 12 characters.
 */
export function parseSizesCell(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;|/]/)) {
    const size = part.trim();
    if (size.length === 0 || size.length > 12) continue;
    const key = size.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(size);
    if (out.length >= 12) break;
  }
  return out;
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
 * Downloadable template: the header row plus two worked examples matching
 * the live catalogue — a sized clothing row (subcategory + sizes) and a
 * jewellery row (subcategory, no sizes). The UI tells sellers to replace
 * or delete them before importing.
 */
export function bulkTemplateCsv(): string {
  const header = (BULK_COLUMNS as readonly string[]).join(",");
  const clothing = [
    "Hand-embroidered cotton kurta with mirror work",
    "Hand-embroidered in Kutch, Gujarat on breathable handloom cotton. Mirror-work yoke, side pockets, and natural-dye finish — an everyday kurta that dresses up.",
    "apparel",
    "womens-fashion",
    "",
    "2499",
    "6206",
    "350",
    "70",
    "50",
    "2",
    "stock",
    "10", // stock per size — 10 each of the sizes listed below
    "S,M,L,XL",
    "",
    "", // rfq_enabled — retail piece, no bulk quote
    "", // rfq_min_qty
    "", // bulk_only
    "Ships flat-folded in tissue; restock lead time 2 weeks.", // seller_note (private)
    "", // image_urls — upload photos in the editor, or paste links here
  ]
    .map(csvCell)
    .join(",");
  const jewellery = [
    "Silver jhumka earrings with fresh-water pearls",
    "Handcrafted 92.5 silver jhumkas from Jaipur, finished with fresh-water pearl drops. Oxidised detailing, butterfly backs, and a gift pouch included.",
    "jewellery",
    "earrings",
    "",
    "1899",
    "7113",
    "60",
    "8",
    "6",
    "3",
    "stock",
    "25",
    "",
    "",
    "yes", // rfq_enabled — also takes wholesale quotes
    "50", // rfq_min_qty — from 50 units
    "", // bulk_only — still sells single retail too
    "", // seller_note
    // image_urls — two links, first becomes the hero
    "https://cdn.example.com/jhumka-front.jpg | https://cdn.example.com/jhumka-worn.jpg",
  ]
    .map(csvCell)
    .join(",");
  return `${header}\r\n${clothing}\r\n${jewellery}\r\n`;
}
