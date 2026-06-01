/**
 * Langfuse cost estimator — Plan P4.C090.
 *
 * Anthropic pricing rolls; this test pins our table so a future
 * miscount surfaces immediately. Cache-read tokens count at 0.1×
 * the input rate; cache-create tokens at 1.25×.
 */

import { describe, expect, it } from "vitest";
import { estimateCost } from "@/lib/observability/langfuse";

describe("estimateCost", () => {
  it("0 input + 0 output → 0", () => {
    expect(estimateCost("claude-opus-4-8", { inputTokens: 0, outputTokens: 0 })).toBe(0);
  });

  it("opus 4.8 — 1M input + 1M output", () => {
    // input 5/M, output 25/M → 30
    expect(
      estimateCost("claude-opus-4-8", {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      }),
    ).toBeCloseTo(30, 4);
  });

  it("sonnet 4.6 — 100k input + 50k output", () => {
    // 3/M × 100k = 0.30 ; 15/M × 50k = 0.75 → 1.05
    expect(
      estimateCost("claude-sonnet-4-6", {
        inputTokens: 100_000,
        outputTokens: 50_000,
      }),
    ).toBeCloseTo(1.05, 4);
  });

  it("haiku 4.5 — 1M input", () => {
    expect(
      estimateCost("claude-haiku-4-5", { inputTokens: 1_000_000, outputTokens: 0 }),
    ).toBeCloseTo(1, 4);
  });

  it("cache reads are 0.1× the input rate", () => {
    const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000 };
    // opus 4.8: 5/M × 0.1 → 0.50
    expect(estimateCost("claude-opus-4-8", usage)).toBeCloseTo(0.5, 4);
  });

  it("cache writes are 1.25× the input rate", () => {
    const usage = { inputTokens: 0, outputTokens: 0, cacheCreateTokens: 1_000_000 };
    // opus 4.8: 5/M × 1.25 → 6.25
    expect(estimateCost("claude-opus-4-8", usage)).toBeCloseTo(6.25, 4);
  });

  it("unknown model falls back to the sonnet rate", () => {
    // 3/M × 1M = 3.00
    const a = estimateCost("claude-imaginary-9-0", {
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(a).toBeCloseTo(3, 4);
  });
});
