import "server-only";

/**
 * Embedding provider factory.
 *
 * Routed off env.EMBEDDING_PROVIDER. Today the only impl is "mock"
 * (deterministic hash-based). Switching to a real provider is one line:
 * add a new branch that returns OpenAiEmbeddingProvider / VoyageEmbedding
 * Provider and flip EMBEDDING_PROVIDER=real in env.
 *
 * Documented in BACKLOG.md → "EMBEDDING_PROVIDER swap (real provider)".
 */

import { env } from "@/lib/env";
import { MockEmbeddingProvider } from "./mock";
import type { EmbeddingProvider } from "./provider";

let cached: EmbeddingProvider | null = null;

export function getEmbeddingProvider(): EmbeddingProvider {
  if (cached) return cached;
  switch (env.EMBEDDING_PROVIDER) {
    case "mock":
      cached = new MockEmbeddingProvider();
      return cached;
    case "real":
      throw new Error(
        "EMBEDDING_PROVIDER=real is not yet implemented. Set EMBEDDING_PROVIDER=mock or wire a real provider in lib/ai/embeddings/.",
      );
    default:
      throw new Error(`Unknown EMBEDDING_PROVIDER: ${env.EMBEDDING_PROVIDER}`);
  }
}

export type { EmbeddingProvider } from "./provider";
export { EMBEDDING_DIMS } from "./provider";
