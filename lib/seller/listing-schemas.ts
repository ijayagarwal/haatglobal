import { z } from "zod";
import {
  DIMENSION_UNITS,
  MAX_DIMENSION_CM,
  MAX_WEIGHT_G,
  shippingGrams,
  toCm,
  toGrams,
  WEIGHT_UNITS,
} from "@/lib/listing/measurements";

/**
 * Schemas for the AI Listing Creator forms.
 *
 * Description: long enough that the AI category-suggest call has a real
 * signal (10 chars is too thin for product context, so we floor at 12).
 * The full listing-generation step in P2.C065 raises this floor again.
 */

export const saveDescriptionSchema = z.object({
  productId: z.string().uuid(),
  description: z
    .string()
    .trim()
    .min(12, "Add at least a sentence about what this is.")
    .max(2000, "Keep this under 2000 characters."),
});
export type SaveDescriptionInput = z.infer<typeof saveDescriptionSchema>;

export const saveCategorySchema = z.object({
  productId: z.string().uuid(),
  // Either a curated slug or the CUSTOM_CATEGORY_SLUG sentinel (defined
  // below) when the seller's craft isn't in the list.
  categorySlug: z.string().trim().min(2, "Pick a category."),
  // Free-text name, used only with the custom sentinel.
  customCategory: z
    .string()
    .trim()
    .max(60, "Keep the category name under 60 characters.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});
export type SaveCategoryInput = z.infer<typeof saveCategorySchema>;

// ---------------------------------------------------------------------------
// Review / publish (P2.C068-070)
// ---------------------------------------------------------------------------

/**
 * Sentinel slug for the "my craft isn't listed" option in the category
 * picker. When this is the chosen categorySlug, the seller's free-text
 * `customCategory` is used and categoryId is cleared. Shared by the form
 * + the publish action so the two never drift.
 */
export const CUSTOM_CATEGORY_SLUG = "__custom__";

export const saveListingEditsSchema = z
  .object({
    productId: z.string().uuid(),
    titleEn: z
      .string()
      .trim()
      .min(10, "Title needs at least 10 characters.")
      .max(120, "Keep the title under 120 characters."),
    descriptionEn: z
      .string()
      .trim()
      .min(50, "Description needs at least 50 characters.")
      .max(2000, "Keep the description under 2000 characters."),
    hsCode: z
      .string()
      .trim()
      .regex(/^[0-9]{4,8}$/, "HS code is 4–8 digits."),
    // Weight as the seller measures it — decimals and a unit (a 1.25 ct
    // stone, a 4.75 g ring). Shipping grams are derived below.
    weightValue: z.coerce
      .number({ message: "Enter the weight." })
      .positive("Weight must be more than 0.")
      .max(10_000_000),
    weightUnit: z.enum(WEIGHT_UNITS).default("g"),
    // Dimensions in the seller's unit (cm, mm or inches), decimals allowed.
    length: z.coerce.number({ message: "Enter the length." }).positive("Must be more than 0."),
    width: z.coerce.number({ message: "Enter the width." }).positive("Must be more than 0."),
    height: z.coerce.number({ message: "Enter the height." }).positive("Must be more than 0."),
    dimensionUnit: z.enum(DIMENSION_UNITS).default("cm"),
    // The SELLER'S price in whole rupees — what they receive per unit. The
    // field keeps its historical name; the buyer's list price (seller price
    // + haat's margin) is derived from it on write (lib/seller/pricing.ts).
    basePriceInr: z.coerce
      .number()
      .int("Set the INR price as a whole number (no paise).")
      .positive()
      .max(10_000_000),
    // Optional — the review editor lets the seller set/correct the category
    // (required for the manual flow, which never passes the category step).
    // The CUSTOM_CATEGORY_SLUG sentinel means "use customCategory instead".
    categorySlug: z
      .string()
      .trim()
      .max(64)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    // Free-text category name, used only when categorySlug is the custom
    // sentinel. Required in that case (enforced in superRefine below).
    customCategory: z
      .string()
      .trim()
      .max(60, "Keep the category name under 60 characters.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    // The shelf inside the category (lib/categories/subcategories.ts).
    // Optional at save; publish requires it when the category defines
    // shelves, and validates the pair belongs together.
    subcategorySlug: z
      .string()
      .trim()
      .max(64)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    // Private seller note (never shown to buyers).
    sellerNote: z
      .string()
      .trim()
      .max(1000, "Keep your note under 1000 characters.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    // GI claim. The seller may CLAIM a Geographical Indication for the piece;
    // the brass GI stamp only shows once an admin verifies it against the
    // registry, so the form never sets giTagCertified — only the region.
    giClaimed: z.boolean().default(false),
    giRegion: z
      .string()
      .trim()
      .max(80, "Keep the GI name under 80 characters.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    // Bulk RFQ — seller opt-in. rfqMinQty required when enabled (superRefine).
    rfqEnabled: z.boolean().default(false),
    rfqMinQty: z.coerce
      .number()
      .int("Whole units only.")
      .min(1, "Minimum must be at least 1.")
      .max(10_000_000)
      .optional(),
    // Wholesale-only — the piece sells only via bulk RFQ, never single. Implies
    // rfqEnabled (enforced in the publish action's rfqColumns).
    bulkOnly: z.boolean().default(false),
    // Availability — every listing is either ready stock (with a quantity)
    // or made to order. Products with variants track stock per-variant and
    // the editor hides this section for them; the publish action is the
    // authoritative gate.
    availability: z.enum(["stock", "made_to_order"]).default("stock"),
    stockQty: z.coerce
      .number()
      .int("Whole units only.")
      .min(0, "Stock can't be negative.")
      .max(1_000_000)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.categorySlug === CUSTOM_CATEGORY_SLUG && !data.customCategory) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customCategory"],
        message: "Name your category — e.g. Hand tools, Brassware.",
      });
    }
    if (data.giClaimed && !data.giRegion) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["giRegion"],
        message: "Name the GI — e.g. Kashmir Pashmina, Banarasi.",
      });
    }
    if ((data.rfqEnabled || data.bulkOnly) && !data.rfqMinQty) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rfqMinQty"],
        message: "Set the minimum quantity for a bulk quote.",
      });
    }
    if (toGrams(data.weightValue, data.weightUnit) > MAX_WEIGHT_G) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["weightValue"],
        message: `That's over ${MAX_WEIGHT_G / 1000} kg — the most a single parcel can carry.`,
      });
    }
    for (const side of ["length", "width", "height"] as const) {
      if (toCm(data[side], data.dimensionUnit) > MAX_DIMENSION_CM) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [side],
          message: `Keep each side under ${MAX_DIMENSION_CM / 100} m.`,
        });
      }
      if (toCm(data[side], data.dimensionUnit) < 0.01) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [side],
          message: "Too small to record — use mm for very small pieces.",
        });
      }
    }
  })
  // Canonical numbers the rest of the system runs on (lib/listing/measurements):
  // whole shipping grams (rounded up, min 1) and centimetres to 2 decimals.
  .transform((d) => ({
    ...d,
    weightG: shippingGrams(d.weightValue, d.weightUnit),
    lengthCm: toCm(d.length, d.dimensionUnit),
    widthCm: toCm(d.width, d.dimensionUnit),
    heightCm: toCm(d.height, d.dimensionUnit),
  }));
export type SaveListingEditsInput = z.infer<typeof saveListingEditsSchema>;
