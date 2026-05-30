import "server-only";

/**
 * Semantic product search (P2.C079).
 *
 * Embeds the query via the provider seam, then asks pgvector to ORDER BY
 * Euclidean distance (`<->`) against products.search_embedding. Euclidean
 * is monotone with cosine for L2-normalised vectors — which our mock
 * provider guarantees and real embeddings (OpenAI, Voyage) also output —
 * so the ranking is identical to cosine but faster to compute.
 *
 * Today the mock provider gives token-overlap-driven results. Phase 3
 * adds re-ranking (Claude scores top 50, returns top 24) — that runs on
 * top of this primitive, not in place of it.
 *
 * Results are scoped to `status="published"` and rows where the embedding
 * exists, so draft/review listings never surface even if a buyer somehow
 * crafted a query that would match them.
 */

import { and, eq, isNotNull, sql } from "drizzle-orm";
import { getEmbeddingProvider } from "@/lib/ai/embeddings/index";
import { db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";

export type SearchProductRow = {
  id: string;
  slug: string | null;
  titleEn: string;
  descriptionEn: string | null;
  basePriceInr: number | null;
  giTagCertified: boolean;
};

/**
 * Serialise a JS number[] into the literal form pgvector expects:
 *   '[0.1,0.2,…]'  →  CAST as ::vector
 */
function vectorLiteral(v: number[]): string {
  return `[${v.join(",")}]`;
}

export async function searchProducts(
  query: string,
  options: { limit?: number } = {},
): Promise<SearchProductRow[]> {
  const limit = options.limit ?? 24;
  const cleaned = query.trim();
  if (cleaned.length === 0) return [];

  const embedding = await getEmbeddingProvider().embed(cleaned);
  const literal = vectorLiteral(embedding);

  return db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      basePriceInr: products.basePriceInr,
      giTagCertified: products.giTagCertified,
    })
    .from(products)
    .where(and(eq(products.status, "published"), isNotNull(products.searchEmbedding)))
    .orderBy(sql`${products.searchEmbedding} <-> ${literal}::vector`)
    .limit(limit);
}
