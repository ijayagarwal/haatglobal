/**
 * Embedding provider seam.
 *
 * Two methods are intentionally enough for the entire marketplace:
 *   embed(text)        → 1536-dim vector for a single document
 *   embedBatch(texts)  → N vectors for a batch (cheaper at scale)
 *
 * Concrete providers live in `mock.ts` (today) and will land for OpenAI
 * (text-embedding-3-small) and Voyage (Phase 3) without touching call
 * sites. Factory in `index.ts` picks one based on EMBEDDING_PROVIDER env.
 *
 * Dimensions are fixed at 1536 across providers: same as the pgvector
 * column on products.search_embedding (spec §14.3, migration 0003). If
 * a future provider has a different native size, downcast in its impl
 * — never let the dimension leak out of the provider boundary.
 */

export const EMBEDDING_DIMS = 1536;

export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
}
