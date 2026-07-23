import "server-only";

/**
 * Custom-category resolver (P-round: T3).
 *
 * When a seller names their own category (the CUSTOM_CATEGORY_SLUG path), we
 * run an AI normalisation pass before writing it:
 *
 *   • It cleans the free text into a buyer-facing label.
 *   • It decides whether the product actually belongs under a curated
 *     category — and when it does, we route the listing there (categoryId
 *     set, customCategory cleared) so it's discoverable and Google-feed
 *     valid. When it doesn't, we keep it custom under the cleaned label.
 *
 * This is best-effort: if the AI is down / unconfigured / errors, we fall
 * back to storing the seller's raw text as the custom label with no curated
 * category. A listing must never be blocked by the normaliser.
 *
 * Shared by the category step (listing-actions) and the review/publish path
 * (listing-publish) so the two never drift.
 */

import { asc, eq } from "drizzle-orm";
import { getLlmProvider } from "@/lib/ai";
import { buildCustomCategoryPrompt } from "@/lib/ai/prompts/custom-category";
import { buildCustomCategoryNormalizationSchema } from "@/lib/ai/schemas/custom-category";
import { db } from "@/lib/db/client";
import { categories, productMedia } from "@/lib/db/schema";

export type ResolvedCustomCategory = {
  /** Nearest curated category id when the AI routed it there; else null. */
  categoryId: string | null;
  /** Cleaned buyer-facing label when kept custom; else null (routed). */
  customCategory: string | null;
  /** True when the AI actually ran and routed to a curated category. */
  routed: boolean;
};

// Route to a curated category only when the model is genuinely confident it
// belongs there — a wrong forced-fit hides the product from its buyers.
const ROUTE_CONFIDENCE_FLOOR = 0.6;

/**
 * Resolve a seller's free-text category into the columns to write.
 * `rawLabel` is what they typed; `productId` scopes the photo lookup for
 * visual context. Never throws — returns the raw-label fallback on any miss.
 */
export async function resolveCustomCategory(
  productId: string,
  rawLabel: string,
  description?: string | null,
): Promise<ResolvedCustomCategory> {
  const trimmed = rawLabel.trim();
  const fallback: ResolvedCustomCategory = {
    categoryId: null,
    customCategory: trimmed.length > 0 ? trimmed : null,
    routed: false,
  };
  if (!trimmed) return fallback;

  const catRows = await db
    .select({
      id: categories.id,
      slug: categories.slug,
      nameEn: categories.nameEn,
      descriptionEn: categories.descriptionEn,
    })
    .from(categories)
    .where(eq(categories.active, true))
    .orderBy(asc(categories.position));
  if (catRows.length === 0) return fallback;

  const photos = await db
    .select({ url: productMedia.url })
    .from(productMedia)
    .where(eq(productMedia.productId, productId))
    .orderBy(asc(productMedia.position))
    .limit(3);
  const photoUrls = photos.map((p) => p.url).filter((u): u is string => Boolean(u));

  const slugs = catRows.map((c) => c.slug) as [string, ...string[]];
  const schema = buildCustomCategoryNormalizationSchema(slugs);
  const { system, user } = buildCustomCategoryPrompt({
    rawLabel: trimmed,
    description,
    categories: catRows,
    photoUrls,
  });

  try {
    const llm = getLlmProvider();
    const { data } = await llm.completeJson({
      tier: "fast",
      system,
      user,
      schema,
      maxTokens: 500,
      traceName: "ai.category.normalize",
    });

    const cleaned = data.normalizedLabel.trim();
    const label = cleaned.length >= 2 ? cleaned : trimmed;

    if (data.fitsCurated && data.confidence >= ROUTE_CONFIDENCE_FLOOR) {
      const match = catRows.find((c) => c.slug === data.nearestCategorySlug);
      if (match) {
        return { categoryId: match.id, customCategory: null, routed: true };
      }
    }
    // Genuinely outside the taxonomy — keep custom, but with the clean label.
    return { categoryId: null, customCategory: label, routed: false };
  } catch {
    // AI down / unconfigured — never block the listing.
    return fallback;
  }
}
