import "server-only";

/**
 * Server-side recompute + persist helper for ERS.
 *
 * Loads the product + its current photo count + the seller's AI metadata,
 * runs computeExportReadinessScore, and writes the result back to
 * products.export_readiness_score. Called synchronously from:
 *   • generateListing  (post-LLM persist)
 *   • saveListingEdits (every Save Changes)
 *   • publishListing   (post-publish, so the score reflects every edit
 *                        the seller made on the review page)
 *
 * Nightly recompute via BullMQ lands at P4 — this is the per-write path
 * the spec calls "synchronous for now".
 */

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { productMedia, products } from "@/lib/db/schema";
import { computeExportReadinessScore } from "./export-readiness";

export async function recomputeAndPersistErs(productId: string): Promise<number | null> {
  const [row] = await db
    .select({
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      hsCode: products.hsCode,
      weightG: products.weightG,
      lengthCm: products.lengthCm,
      widthCm: products.widthCm,
      heightCm: products.heightCm,
      basePriceInr: products.basePriceInr,
      categoryId: products.categoryId,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      shipToCountryCodes: products.shipToCountryCodes,
      aiMetadata: products.aiMetadata,
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!row) return null;

  const [{ photoCount }] = (await db
    .select({ photoCount: sql<number>`count(*)::int` })
    .from(productMedia)
    .where(eq(productMedia.productId, productId))
    .limit(1)) as Array<{ photoCount: number }>;

  const { score } = computeExportReadinessScore({
    titleEn: row.titleEn,
    descriptionEn: row.descriptionEn,
    hsCode: row.hsCode,
    weightG: row.weightG,
    lengthCm: row.lengthCm,
    widthCm: row.widthCm,
    heightCm: row.heightCm,
    basePriceInr: row.basePriceInr,
    categoryId: row.categoryId,
    giTagCertified: row.giTagCertified,
    giTagRegion: row.giTagRegion,
    shipToCountryCodes: row.shipToCountryCodes,
    photoCount,
    searchTags: row.aiMetadata?.searchTags,
  });

  await db.update(products).set({ exportReadinessScore: score }).where(eq(products.id, productId));

  return score;
}
