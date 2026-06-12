import { z } from "zod";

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
  categorySlug: z.string().trim().min(2, "Pick a category."),
});
export type SaveCategoryInput = z.infer<typeof saveCategorySchema>;

// ---------------------------------------------------------------------------
// Review / publish (P2.C068-070)
// ---------------------------------------------------------------------------

export const saveListingEditsSchema = z.object({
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
  weightG: z.coerce.number().int().positive().max(100_000),
  lengthCm: z.coerce.number().positive().max(1000),
  widthCm: z.coerce.number().positive().max(1000),
  heightCm: z.coerce.number().positive().max(1000),
  basePriceInr: z.coerce
    .number()
    .int("Set the INR price as a whole number (no paise).")
    .positive()
    .max(10_000_000),
  // Optional — the review editor lets the seller set/correct the category
  // (required for the manual flow, which never passes the category step).
  categorySlug: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});
export type SaveListingEditsInput = z.infer<typeof saveListingEditsSchema>;
