import "server-only";

/**
 * AI provider entry point.
 *
 * Callers import `getLlmProvider` from here and never reach into provider
 * modules directly. The concrete backend is chosen by AI_PROVIDER at boot:
 * "anthropic" (default) or "openai". They're drop-in interchangeable behind
 * the LlmProvider interface, so switching is a single env flip with no
 * call-site churn.
 *
 * Memoised across module lifetime; the underlying SDK clients are internally
 * idempotent.
 */

import { env } from "@/lib/env";
import { AnthropicProvider } from "./claude";
import { OpenAiProvider } from "./openai";
import type { LlmProvider } from "./provider";

/**
 * Effective AI backend. AI_PROVIDER wins when pinned; otherwise auto-detect
 * OpenAI when its key is present, else Anthropic. So adding OPENAI_API_KEY to
 * a live deployment switches the backend with no code change or downtime.
 */
export function resolveAiProvider(): "anthropic" | "openai" {
  if (env.AI_PROVIDER) return env.AI_PROVIDER;
  return env.OPENAI_API_KEY ? "openai" : "anthropic";
}

let cached: LlmProvider | null = null;

export function getLlmProvider(): LlmProvider {
  if (!cached) {
    cached = resolveAiProvider() === "openai" ? new OpenAiProvider() : new AnthropicProvider();
  }
  return cached;
}

export type {
  LlmCompleteOptions,
  LlmContent,
  LlmImageInput,
  LlmJsonOptions,
  LlmModelTier,
  LlmProvider,
  LlmTextInput,
  LlmUsage,
} from "./provider";
