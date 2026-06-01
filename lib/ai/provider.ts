/**
 * LLM provider abstraction.
 *
 * Every Claude call in the codebase goes through this seam. The concrete
 * Anthropic SDK wrapper lives in `claude.ts`; callers depend only on the
 * `LlmProvider` interface so we can route per task (Opus 4.8 for quality,
 * Sonnet 4.6 for high-volume, Haiku 4.5 for fast classification), swap in
 * a stub for tests, or wire OpenAI later (Phase 3+) without touching call
 * sites.
 *
 * Two methods:
 *   complete()      → plain text response.
 *   completeJson()  → structured response validated against a Zod schema
 *                     using Anthropic's messages.parse() helper.
 *
 * Image inputs are first-class because the AI Listing Creator (P2.C061+)
 * always sends photos. URL form is preferred (Supabase Storage signed URLs);
 * base64 is available for tests + dev.
 */

import type { z } from "zod";

export type LlmModelTier = "quality" | "balanced" | "fast";

export type LlmTextInput = { type: "text"; text: string };

export type LlmImageInput =
  | { type: "image"; source: { type: "url"; url: string } }
  | {
      type: "image";
      source: {
        type: "base64";
        mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
        data: string;
      };
    };

export type LlmContent = LlmTextInput | LlmImageInput;

export type LlmUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
};

export type LlmCompleteOptions = {
  /** Quality tier — determines model selection. Default: "balanced". */
  tier?: LlmModelTier;
  /** System prompt. Marked for prompt caching at the breakpoint. */
  system: string;
  /** User message content. Photos + text in any order. */
  user: LlmContent[];
  /** Max output tokens. Default: 4000. */
  maxTokens?: number;
  /** Adaptive thinking is on by default; pass `false` to disable. */
  think?: boolean;
  /** Trace-name override for the Langfuse wrapper (P4.C087). When
   *  unset, the provider falls back to "ai.complete" / "ai.completeJson".
   *  Listing-creator paths pass "ai.listing.generate" etc. */
  traceName?: string;
};

export type LlmJsonOptions<T> = LlmCompleteOptions & {
  /** Zod schema the response is validated against via messages.parse(). */
  schema: z.ZodType<T>;
};

export interface LlmProvider {
  complete(opts: LlmCompleteOptions): Promise<{ text: string; usage: LlmUsage }>;
  completeJson<T>(opts: LlmJsonOptions<T>): Promise<{ data: T; usage: LlmUsage }>;
}
