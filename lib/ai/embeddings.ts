import "server-only";

/**
 * Embedding job hook — placeholder until P2.C076-080.
 *
 * Called synchronously from publishListing today. When real embeddings
 * land (mock-deterministic provider behind an interface, then real
 * provider in Phase 3), this file owns the seam: callers stay the same,
 * the call goes async, and search_embedding gets populated.
 *
 * The signature here is what publishListing will keep calling — change
 * the impl, not the call sites.
 */

export type EnqueueEmbeddingResult = {
  ok: boolean;
  scheduled: boolean;
  reason?: string;
};

export async function enqueueProductEmbedding(productId: string): Promise<EnqueueEmbeddingResult> {
  // BACKLOG: real implementation lands at P2.C076-080.
  // Mock provider returns deterministic embeddings; real OpenAI provider
  // swaps in by env. The job is fire-and-forget at publish time; failures
  // log + retry, never block the user-facing publish path.
  if (!productId) {
    return { ok: false, scheduled: false, reason: "missing productId" };
  }
  return { ok: true, scheduled: false, reason: "embedding-job stub (P2.C076-080)" };
}
