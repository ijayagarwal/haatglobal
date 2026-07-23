import { z } from "zod";

/**
 * Custom-category normalisation output schema.
 *
 * When a seller's craft isn't in the curated taxonomy they type a free-text
 * category. This call cleans that text and decides whether it actually
 * belongs under one of the curated categories after all:
 *
 *   • normalizedLabel   — the seller's text as a clean, buyer-facing label
 *                         ("brassware stuff" → "Brassware", "hand-tools" →
 *                         "Hand Tools"). Title-case, no trailing junk.
 *   • nearestCategorySlug — the single closest curated category (always a
 *                         real slug; the model picks the best even when the
 *                         fit is loose).
 *   • fitsCurated       — true only when that nearest category is a genuine
 *                         home for the product. When true we route the
 *                         listing to it (so it's discoverable + feed-valid);
 *                         when false we keep it custom under normalizedLabel.
 *   • confidence        — 0..1 in the overall assessment.
 *   • reason            — one short sentence for the seller.
 */
export function buildCustomCategoryNormalizationSchema(slugs: readonly [string, ...string[]]) {
  return z.object({
    normalizedLabel: z.string().trim().min(2).max(60),
    nearestCategorySlug: z.enum(slugs),
    fitsCurated: z.boolean(),
    confidence: z.number().min(0).max(1),
    reason: z.string().trim().min(2).max(200),
  });
}

export type CustomCategoryNormalization = {
  normalizedLabel: string;
  nearestCategorySlug: string;
  fitsCurated: boolean;
  confidence: number;
  reason: string;
};
