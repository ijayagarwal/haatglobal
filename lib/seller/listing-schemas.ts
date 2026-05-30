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
