import "server-only";

/**
 * Product embedding job. Called from publishListing (P2.C071) as a
 * non-blocking side effect.
 *
 * Flow:
 *   1. Load the product + category + AI search tags.
 *   2. Build a single "indexable text" string from those fields.
 *   3. Embed via the provider seam (mock today, real in Phase 3).
 *   4. Write the 1536-dim vector to products.search_embedding (pgvector).
 *
 * Failures are surfaced via the result envelope so the publish action can
 * log without disturbing the user-facing path. Re-running over an
 * already-embedded product simply overwrites the vector — idempotent.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { categories, products } from "@/lib/db/schema";
import { getEmbeddingProvider } from "./embeddings/index";
import { buildIndexableText } from "./embeddings/text";

export { buildIndexableText };

export type EnqueueEmbeddingResult = {
  ok: boolean;
  scheduled: boolean;
  reason?: string;
};

export async function enqueueProductEmbedding(productId: string): Promise<EnqueueEmbeddingResult> {
  if (!productId) {
    return { ok: false, scheduled: false, reason: "missing productId" };
  }

  const [row] = await db
    .select({
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      aiMetadata: products.aiMetadata,
      categoryName: categories.nameEn,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(eq(products.id, productId))
    .limit(1);

  if (!row) {
    return { ok: false, scheduled: false, reason: "product not found" };
  }

  const text = buildIndexableText({
    titleEn: row.titleEn,
    descriptionEn: row.descriptionEn,
    searchTags: row.aiMetadata?.searchTags,
    categoryName: row.categoryName,
  });

  if (!text || text.length < 4) {
    return { ok: false, scheduled: false, reason: "no indexable text" };
  }

  let embedding: number[];
  try {
    embedding = await getEmbeddingProvider().embed(text);
  } catch (e) {
    return {
      ok: false,
      scheduled: false,
      reason: e instanceof Error ? e.message : "embedding provider error",
    };
  }

  await db.update(products).set({ searchEmbedding: embedding }).where(eq(products.id, productId));

  return { ok: true, scheduled: true };
}

// buildIndexableText now lives in ./embeddings/text — re-exported above so
// existing call sites keep importing from this module.
