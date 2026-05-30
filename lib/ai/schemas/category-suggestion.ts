import { z } from "zod";

/**
 * Category-suggestion output schema.
 *
 * The slug is constrained to the seeded category set so the model can't
 * hallucinate a category we don't render. confidence is 0..1 — if it's
 * below ~0.5 the UI surfaces it as a suggestion-not-a-decision and lets
 * the seller override freely.
 *
 * The reason is one short sentence the UI shows next to the suggestion
 * ("This looks like a handwoven silk shawl from a textile cluster").
 */

export function buildCategorySuggestionSchema(slugs: readonly [string, ...string[]]) {
  return z.object({
    categorySlug: z.enum(slugs),
    confidence: z.number().min(0).max(1),
    reason: z.string().trim().min(2).max(200),
  });
}

export type CategorySuggestion = {
  categorySlug: string;
  confidence: number;
  reason: string;
};
