/**
 * Deterministic, hash-based mock embedding provider.
 *
 * Same text in → same vector out. Texts that share tokens cluster in cosine
 * space, so semantic-search results are *consistent* in dev without paying
 * an OpenAI/Voyage bill on every save. Good enough for the P2 exit
 * verification and for E2E suites; obviously not a real semantic model.
 *
 * Algorithm (simple, no deps):
 *   1. Tokenise: lowercase, split on non-alphanumerics, drop tokens <2 chars.
 *   2. For each token, hash → bucket index in [0, dims). Increment bucket.
 *      Bigrams hash too so word order weakly matters.
 *   3. L2-normalise the vector — pgvector's `<->` operator we ORDER BY is
 *      Euclidean distance, which is monotone with cosine on unit vectors.
 *
 * Result: token-overlapping documents are close; unrelated documents are
 * far. Trivial to test, trivial to swap.
 */

import { EMBEDDING_DIMS, type EmbeddingProvider } from "./provider";

const MIN_TOKEN_LEN = 2;

function tokenise(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= MIN_TOKEN_LEN);
}

function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function l2Normalise(v: number[]): number[] {
  let mag = 0;
  for (const x of v) mag += x * x;
  if (mag === 0) return v;
  const inv = 1 / Math.sqrt(mag);
  return v.map((x) => x * inv);
}

export function mockEmbed(text: string, dims: number = EMBEDDING_DIMS): number[] {
  const out = new Array<number>(dims).fill(0);
  const tokens = tokenise(text);

  // Unigrams: each contributes +1 to its bucket.
  for (const t of tokens) {
    const idx = fnv1a32(t) % dims;
    out[idx] += 1;
  }
  // Bigrams: weight slightly less so unigrams dominate; gives word-order
  // sensitivity without overwhelming the signal.
  for (let i = 0; i < tokens.length - 1; i++) {
    const idx = fnv1a32(`${tokens[i]} ${tokens[i + 1]}`) % dims;
    out[idx] += 0.5;
  }

  return l2Normalise(out);
}

export class MockEmbeddingProvider implements EmbeddingProvider {
  async embed(text: string): Promise<number[]> {
    return mockEmbed(text);
  }
  async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map((t) => mockEmbed(t));
  }
}
