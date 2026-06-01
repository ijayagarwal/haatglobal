import "server-only";

/**
 * Langfuse tracing seam — Plan P4.C087, Build Spec §11.2.
 *
 * Today: structured-log every Claude call with model + tokens +
 * latency + estimated cost. Tomorrow (when LANGFUSE_PUBLIC_KEY +
 * LANGFUSE_SECRET_KEY are set): delegate to the langfuse Node SDK
 * by swapping this file. Every call site uses `withLangfuseTrace`
 * — no per-site changes when the real client lands.
 *
 * Cost estimation: pulled from Anthropic's public pricing (Jan 2026
 * snapshot). When prices move we update CLAUDE_PRICES here; nothing
 * else changes. Cache hits use the cache_read rate (0.1× input);
 * cache writes use the cache_create rate (1.25× input). Output stays
 * at the headline output rate.
 */

import { log } from "@/lib/log";

/** USD per million tokens — Anthropic public pricing snapshot. */
const CLAUDE_PRICES: Record<
  string,
  { inputPer1M: number; outputPer1M: number; cacheReadMult: number; cacheCreateMult: number }
> = {
  "claude-opus-4-8": {
    inputPer1M: 5,
    outputPer1M: 25,
    cacheReadMult: 0.1,
    cacheCreateMult: 1.25,
  },
  "claude-opus-4-7": {
    inputPer1M: 5,
    outputPer1M: 25,
    cacheReadMult: 0.1,
    cacheCreateMult: 1.25,
  },
  "claude-sonnet-4-6": {
    inputPer1M: 3,
    outputPer1M: 15,
    cacheReadMult: 0.1,
    cacheCreateMult: 1.25,
  },
  "claude-haiku-4-5": {
    inputPer1M: 1,
    outputPer1M: 5,
    cacheReadMult: 0.1,
    cacheCreateMult: 1.25,
  },
};
const FALLBACK_PRICE = CLAUDE_PRICES["claude-sonnet-4-6"];

export type TraceUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheCreateTokens?: number;
};

export type TraceResult<T> = {
  result: T;
  /** Wall-clock latency in ms. */
  latencyMs: number;
  /** Estimated USD cost. */
  estimatedUsdCost: number;
  /** Token usage. */
  usage: TraceUsage;
};

/**
 * Wrap a Claude call. Records start + end + latency + tokens + a
 * USD cost estimate. The wrapper itself is observable (a "ai.call"
 * breadcrumb on the request scope) so error captures include the
 * traces alongside.
 */
export async function withLangfuseTrace<T extends { usage: TraceUsage }>(input: {
  name: string;
  model: string;
  /** Arbitrary structured metadata; never includes raw prompt content. */
  metadata?: Record<string, unknown>;
  run: () => Promise<T>;
}): Promise<TraceResult<T>> {
  const t0 = Date.now();
  try {
    const result = await input.run();
    const latencyMs = Date.now() - t0;
    const estimatedUsdCost = estimateCost(input.model, result.usage);
    log.info(
      {
        traceName: input.name,
        model: input.model,
        latencyMs,
        usage: result.usage,
        estimatedUsdCost,
        ...(input.metadata ?? {}),
      },
      "ai.call",
    );
    return { result, latencyMs, estimatedUsdCost, usage: result.usage };
  } catch (err) {
    const latencyMs = Date.now() - t0;
    log.error(
      {
        traceName: input.name,
        model: input.model,
        latencyMs,
        error: err instanceof Error ? err.message : String(err),
        ...(input.metadata ?? {}),
      },
      "ai.call failed",
    );
    throw err;
  }
}

/**
 * Estimate USD cost for a Claude call's token usage. Returned as a
 * decimal float; round at the display layer.
 */
export function estimateCost(model: string, usage: TraceUsage): number {
  const price = CLAUDE_PRICES[model] ?? FALLBACK_PRICE;
  if (!price) return 0;
  const inputCost = ((usage.inputTokens ?? 0) * price.inputPer1M) / 1_000_000;
  const outputCost = ((usage.outputTokens ?? 0) * price.outputPer1M) / 1_000_000;
  const cacheReadCost =
    ((usage.cacheReadTokens ?? 0) * price.inputPer1M * price.cacheReadMult) / 1_000_000;
  const cacheCreateCost =
    ((usage.cacheCreateTokens ?? 0) * price.inputPer1M * price.cacheCreateMult) / 1_000_000;
  return inputCost + outputCost + cacheReadCost + cacheCreateCost;
}

export const _CLAUDE_PRICES_FOR_TESTS = CLAUDE_PRICES;
