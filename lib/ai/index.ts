import "server-only";

/**
 * AI provider entry point.
 *
 * Callers import `llm` from here and never reach into provider modules
 * directly. Same pattern as lib/integrations/kyc — swap OpenAI / Bedrock /
 * etc. in by adding a factory branch, no call-site churn.
 *
 * Memoised across module lifetime; the Anthropic SDK client is internally
 * idempotent.
 */

import { AnthropicProvider } from "./claude";
import type { LlmProvider } from "./provider";

let cached: LlmProvider | null = null;

export function getLlmProvider(): LlmProvider {
  if (!cached) cached = new AnthropicProvider();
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
